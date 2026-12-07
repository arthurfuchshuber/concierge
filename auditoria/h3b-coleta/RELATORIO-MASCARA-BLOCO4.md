# Bloco 4 · Relatório para nova auditoria independente (revisão 5)

Data: 07/12/2026. Este relatório **não declara o pacote aprovado**. Ele entrega os artefatos para uma nova auditoria independente.

## 1. Causa exata da inconsistência U04/U05

Os resultados de U04 e U05 na matriz da revisão 4 **eram reais**: reproduzi os dois casos executando no PostgreSQL 16 o `teste-mascara.sql` baixado do commit `3f478c8` (SHA-256 conferido), e eles saem mascarados. Mas **a explicação do relatório estava errada**, porque eles passavam por coincidência, não por um tratamento de codificação. Os grupos capturados pela M5 da revisão 4 (`regexp_match`) mostram o porquê:

| Caso | Fronteira (grupo 1) | "Nome" reconhecido (grupo 2) | Valor mascarado |
|---|---|---|---|
| U04 `api%5Fkey=FAKEu4` | `%` | `5Fkey=` | `FAKEu4` |
| U05 `%22apikey%22%3A%22FAKEu5%22%7D` | `%` | `22apikey%22%3A` | `%22FAKEu5%22%7D` |

O `%` funcionava como fronteira e os dígitos hexadecimais seguintes (`5F`, `22`) eram absorvidos como se fizessem parte do nome, porque `[A-Za-z0-9_-]*` aceita letras e dígitos. Como a palavra `key` estava escrita por extenso depois da codificação, o padrão casava. Não existe nenhuma decodificação na cadeia.

**A mesma coincidência deixava segredos vazar em variações próximas.** Com os 25 casos novos, a revisão 4 aprovou 110 de 122 e **vazou segredo fictício em 6**:
- K09: token em URL aninhada com codificação dupla `%253D`;
- K10: senha em URL com codificação dupla `%2540`;
- K11: nome partido por letra codificada, `to%6Ben`;
- K12: nome inteiro codificado;
- K14: `api%5Fkey%253D`;
- K25: `Bearer%2520`.

Em outros 4 casos (K03, K04, K06, K15) a revisão 4 apagou os parâmetros seguintes, que eram legítimos. Em K24 ela mascarou, mas o esperado era omitir.

## 2. Correção (revisão 5), sem decodificar o texto

A cadeia não decodifica o texto. Os padrões passam a reconhecer **só as formas codificadas que interessam**, simples ou duplas (`%XX` e `%25XX`):

- **Nome sensível (M5 e M5e):** cada caractere é uma letra, um dígito, `_`, `-` ou `%5F`, `%2D` ou `%2E` (as formas codificadas de `_`, `-` e `.`). O nome **não pode conter `%3D`, `%3A`, `%26` nem `%22`**. Com isso ele não engole o separador nem o segredo.
- **M5**, separador literal (`=`, `:`, `:=`, `=>`): o valor vai até o próximo delimitador literal e inclui qualquer `%XX`. Assim, `password=p%26ss` não deixa sobrar `ss`.
- **M5e**, separador codificado (`%3D` ou `%3A`, simples ou duplo), nova: o valor pode estar entre aspas codificadas (`%22…%22`) ou ir até um delimitador codificado (`%20`, `%2C`, `%26`, `%7D`, `%22`, `%27`, `%3B`). Isso preserva os parâmetros seguintes, como `%26lang%3Dpt`.
- **M1b** e **M4** passam a aceitar a codificação dupla (`%2520`, `%253A%252F%252F…%2540`). O valor do `Bearer` termina em delimitador literal ou codificado.
- **Detector residual:** os padrões novos foram espelhados, e entrou uma regra nova. **Qualquer letra ou dígito codificado** (`%30-%39`, `%41-%5A`, `%61-%7A`, inclusive em codificação dupla) faz o campo inteiro ser omitido. Uma URL nunca precisa codificar letras e dígitos, então isso só aparece em texto ofuscado: é o que pega K11 e K12, onde a máscara não tem como reconhecer o nome. Acentos em UTF-8 (`%C3%A9`), `%20`, `%2C`, `%25` e as demais pontuações não acionam a regra (K17 a K20).
- Em `seguros`, um valor de entrada nulo continua nulo, em vez de virar texto vazio.

## 3. Q15c: o que passa pela máscara e o que não passa

**Antes,** sete `current_setting(...)` e os campos `current_user`, `session_user` e `current_database()` iam direto para o JSON, sem máscara. A afirmação de cobertura integral do relatório anterior estava **errada**.

**Agora,** esses 11 valores entram em `brutos` como `config_sessao` e passam pela mesma cadeia e pelo mesmo detector:
- `pgrst.db_max_rows`, `pgrst.db_schemas`, `pgrst.db_extra_search_path`, `pgrst.db_pre_request`, `pgrst.db_aggregates_enabled`;
- `statement_timeout`, `TimeZone`, `standard_conforming_strings`;
- `papel_da_sessao`, `usuario_da_sessao`, `banco`.

No teste, `pgrst.db_pre_request = 'public.check_request(apikey=FAKEsessaoPre)'` saiu como `public.check_request(apikey=[omitido])`.

**O que continua sem máscara no bloco 4, e por quê.** São só identificadores e metadados gerados pelo próprio banco:
- `jobid`, `active`, `runid`, `status`, `start_time`, `end_time`, contagens e durações: números, booleanos, datas ou um conjunto fixo de valores do pg_cron;
- `jobname`, `schedule`, `database`, `username`: nome do job, expressão cron e nomes de banco e de papel;
- em Q15c, os nomes de banco, de papel e de parâmetro, e os textos fixos `origem` e `observacao`, escritos no próprio SQL.

Nenhum desses campos é criado para guardar credencial. O risco que sobra é alguém ter posto um segredo no nome de um job ou de um papel. Isso fica registrado como limitação, sem afirmar que é impossível.

## 4. SQL exato da máscara e do detector, na ordem de execução

As chamadas `regexp_replace` são aninhadas: a mais interna roda primeiro, e no arquivo as expressões aparecem de cima para baixo na ordem em que rodam. A ordem é M1, M1b, M2, M3a, M3b, M3c, M4, M5, M5e, M6a, M6b, M7 e, por último, M5b. Trecho copiado byte a byte do `bloco4.sql`:

```sql
mascarados as (
  select t.tipo, t.chave, length(t.original) as tamanho_original,
         regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           coalesce(t.original, ''),
           -- M1: credenciais em URL (esquema://usuario:senha@host)
           '(://)[^/@[:space:]"'']+@', '\1[omitido]@', 'g'),
           -- M1b: o mesmo em URL codificada, simples ou dupla (%3A%2F%2Fusuario%3Asenha%40host, %253A%252F%252F...%2540)
           '(%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff])[^/@[:space:]"''&?#]+(%(25)*40)', '\1[omitido]\5', 'g'),
           -- M2: JWT completo (cabeçalho.carga.assinatura)
           'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*', '[omitido:jwt]', 'g'),
           -- M3: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack, AWS, Google, SendGrid, Resend, OpenAI/Anthropic)
           '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+', '[omitido:chave]', 'g'),
           'A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}', '[omitido:chave]', 'g'),
           -- M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)
           '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]"''?#&]+', '\1[omitido]', 'g'),
           -- M4: esquemas de autorização (Bearer / Basic), também com espaço codificado (%20, %2520 ou +)
           --     e com concatenação literal ('Bearer ' || 'valor'); o valor termina em delimitador
           --     literal ou codificado (%20 %2C %26 %7D %22 %27 %3B)
           '(bearer|basic)([[:space:]]|%(25)*20|[+])+(''[[:space:]]*[|][|][[:space:]]*'')?([^[:space:]"'',;}&%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+', '\1 [omitido]', 'gi'),
           -- M5: pares nome=valor, nome: valor, nome := valor ou nome => valor com separador LITERAL, cujo NOME
           --     contém auth, token, secret, key, pass, pwd, signature, cookie, session ou credential; o nome
           --     aceita _ - . codificados (%5F %2D %2E, simples ou duplos). O valor vai até o próximo
           --     delimitador literal (inclui qualquer %XX, para não deixar resto de segredo).
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?[[:space:]]*(:=|=>|[:=])[[:space:]]*)("[^"]*"|''[^'']*''|[^[:space:],&;}"'')]+)',
           '\1\2[omitido]', 'gi'),
           -- M5e: o mesmo com separador CODIFICADO (%3D ou %3A, simples ou duplo), típico de URL aninhada ou
           --     JSON codificado. Valor entre aspas codificadas (%22...%22) ou até um delimitador codificado,
           --     para preservar os parâmetros seguintes (por exemplo %26lang%3Dpt).
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?[[:space:]]*(%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*)("[^"]*"|''[^'']*''|%(25)*22([^%]|%(25)*(?!22)[0-9A-Fa-f]{2})*%(25)*22|([^[:space:],&;}"'')%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+)',
           '\1\2[omitido]', 'gi'),
           -- M6: sequências opacas longas (base64/base64url com 40+ caracteres e ao menos um dígito;
           --     o dígito evita apagar nomes longos de funções como reconcile_superseded_stays_...)
           '(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}', '[omitido:longo]', 'g'),
           '(?=[A-Za-z0-9+/]*[0-9])[A-Za-z0-9+/]{40,}={0,2}', '[omitido:longo]', 'g'),
           -- M7: hexadecimal longo (32+), típico de segredos e assinaturas
           '[0-9A-Fa-f]{32,}', '[omitido:hex]', 'g'),
           -- M5b: pares no formato jsonb_build_object('nome', 'valor') com nome sensível
           '''([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*)''[[:space:]]*,[[:space:]]*''[^'']*''',
           '''\1'', ''[omitido]''', 'gi') as mascarado
  from brutos t
),
seguros as (
  select m.tipo, m.chave, m.tamanho_original,
         case
           when m.tamanho_original is null then null
           when m.tipo like 'config%' and m.chave ~* '(secret|jwt|key|password|token)'
             then '[omitido: nome de parâmetro sensível]'
           when (m.mascarado ~* 'eyJ[A-Za-z0-9_-]{8,}'
            or m.mascarado ~* '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)'
            or m.mascarado ~* '[[:<:]]sk-[A-Za-z0-9_-]{20,}'
            or m.mascarado ~* '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]'
            or m.mascarado ~* '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]'
            or m.mascarado ~* '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?[[:space:]]*(:=|=>|[:=]|%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*(%(25)*22|["''])?[A-Za-z0-9]'
            or m.mascarado ~* '://[^/@[:space:]]+:[^/@[:space:]]+@'
            or m.mascarado ~* '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40'
            or m.mascarado ~* '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])'
            or m.mascarado ~* '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]'
            or m.mascarado ~* '''[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*''[^''[]')
             then '[omitido: possível segredo não mascarado com segurança]'
           else m.mascarado
         end as texto_seguro
  from mascarados m
```

**`\1` e `\2` com `standard_conforming_strings = on`.** A barra invertida dentro de `'...'` é um caractere comum. O `regexp_replace` recebe `\1` e o interpreta como "texto capturado pelo grupo 1". Em M5 e M5e, `\1` é o caractere de fronteira e `\2` é o nome com o separador. Em M1b, `\5` é o `%40` ou `%2540` original. Com `off`, o literal `'\1'` vira o caractere 0x01: a máscara continua apagando o segredo, mas apaga também o trecho que deveria manter.

## 5. Testes

- **Casos.** `casos-teste.tsv` tem 122 casos: os 97 anteriores, sem nenhuma alteração, e 25 novos de codificação (K01–K25). Ele foi **publicado no commit `3c52b52` antes** de qualquer mudança no bloco 4.
- **Script.** `mktest.py` gera o `teste-mascara.sql` copiando a cadeia e o detector **byte a byte** do `bloco4.sql`. O gerador confere essa cópia, e os SHA-256 da cadeia e do detector ficam no cabeçalho do script.
- **Matriz.** `mkmatriz.py` gera a matriz direto da saída `psql --csv`; os CSV brutos também vão anexados (`resultado-execucao-on.csv`, `resultado-execucao-off.csv`).
- **Critério de aprovação.** Um caso só é aprovado quando quatro coisas valem ao mesmo tempo:
  1. a classe obtida é a esperada (MASCARADO, OMITIDO ou INALTERADO);
  2. nenhum dos segredos fictícios listados aparece na saída;
  3. todos os trechos úteis listados continuam presentes;
  4. o detector residual foi acionado exatamente nos casos que saem OMITIDOS (a matriz mostra a saída da máscara antes do detector e se ele foi acionado).

| Execução | Classe esperada | Segredo ausente | Estrutura preservada |
|---|---|---|---|
| revisão 5, `on` | 122/122 | 122/122 | 122/122 |
| revisão 5, `off` | 122/122 | 122/122 | 102/122 |
| revisão 4 (publicada), `on`, mesmos 122 casos | 115/122 | 116/122 | 117/122 |

A revisão 4 aprovou 110 de 122. As falhas estão na seção 1.

## 6. Revalidação do pacote (PostgreSQL 16.15, banco UTF-8, `default_transaction_read_only = on`)

- **Bloco 1:** 10 linhas.
- **Bloco 2:** 2 linhas, no banco com stubs das funções.
- **Bloco 3:** 6 linhas.
- **Bloco 4:** 4 linhas (Q13a, Q13b, Q13c, Q15c), sem erro, com `on` e com `off`.
- **Stubs de cron:** quatro jobs e quatro execuções com segredos fictícios. Inclui um comando com token aninhado, senha com codificação dupla e `to%6Ben`, e um `return_message` com JSON codificado.
- **Segredos na saída do bloco 4:** nenhum valor fictício aparece, nem com `on` nem com `off`. O comando com `to%6Ben` saiu omitido, com o motivo e o tamanho original (177).
- **URL do cron:** sai sem query string e sem credenciais, por exemplo `https://h.example.com/cb` e `https://[omitido]@abcd.supabase.co/…`.
- **Campos:** Q13a tem jobid, jobname, schedule, active, database, username, tamanho_original_do_comando, url_sem_parametros e comando. Q13b tem runid, jobname, status, start_time, end_time, tamanho_original_do_retorno e retorno. Q13c tem jobname, status, execucoes e maior_duracao. Q15c tem os 4 grupos e a ressalva sobre o PostgREST.
- **Comandos de escrita:** fora de comentários e literais, nenhum dos arquivos `.sql` contém comando de escrita ou de controle. Cada arquivo é uma única instrução, que começa com `select` ou `with`.
- **Blocos 1, 2 e 3:** idênticos, byte a byte, aos das revisões 2, 3 e 4.

## 7. Limitações que permanecem

1. Um segredo curto sem nome, sem prefixo e sem estrutura (E01), ou uma sequência longa sem dígito (E02), não é reconhecível.
2. Os falsos positivos F01–F06 escondem um pouco de texto legítimo. Algum texto com letra codificada também sai omitido inteiro, de propósito.
3. Codificações exóticas, como `%u0041` ou codificação tripla, só são cobertas se acionarem o detector de letra codificada. Base64 dentro de URL segue as regras M6.
4. Segredo em identificador (jobname, nome de papel) não é mascarado (seção 3).
5. Os stubs de pg_cron reproduzem as colunas usadas, mas a execução real só acontece quando o titular rodar o bloco. Se o editor negar acesso ao esquema `cron`, o bloco 4 falha inteiro com erro de permissão.

## 8. Confirmações

- Todos os resultados vêm de execução real no PostgreSQL 16.15 local e descartável.
- **Nenhuma consulta foi executada em produção.** Nenhum dado nem configuração foi alterado.
- Nenhuma migration, nenhum merge e nada publicado no Lovable. A única publicação foi a branch órfã de auditoria `auditoria/h3b-coleta` (sem PR), autorizada pelo titular.
- H3-b.1 e H3-b.2 continuam sem início. Pacote **não declarado aprovado**.
