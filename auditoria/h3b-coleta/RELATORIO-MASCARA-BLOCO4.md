# Bloco 4 · Relatório para auditoria independente da máscara de segredos (revisão 4)

Data: 07/12/2026. Escopo: só o pacote de coleta H3-b (4 blocos SQL somente leitura). Este relatório **não declara o pacote aprovado**; a aprovação cabe à auditoria independente sobre os arquivos reais.

## 1. Arquivos entregues e SHA-256

| Arquivo | SHA-256 | Situação |
|---|---|---|
| `bloco1.sql` | `7268e86387ecb841bbe3e2eaeba9e19351a105e0b0faec80f241d101ba3f4fd1` | idêntico à revisão 2 e à revisão 3 |
| `bloco2.sql` | `0d188ee97a14700bb8d0f6515a2d6d21fde2b9f1bbfb3dbdb1c4d00982c50ce3` | idêntico à revisão 2 e à revisão 3 |
| `bloco3.sql` | `1ec5e2083ed9a0f6676c8bfa50738416bf58dd8bf7e5925d5dffa2d7a8dacaa3` | idêntico à revisão 2 e à revisão 3 |
| `bloco4.sql` | `db335a68b85bbc903f14af8994320746ce866bf3fd014cd96a39db88ed5bb3f5` | **revisão 4** (a revisão 3 tinha SHA-256 `d0a5068fcb87cf1e0ab0c9c5f472751c43ad60271fcb55fda580423e9b0ac40a`) |
| `bloco4-revisao3-para-revisao4.diff` | `847bf3cbb43d1f5326dc72019d2409fd859d2c921b0deeb25980f1944be75c71` | diferença exata entre as revisões 3 e 4 do bloco 4 |
| `teste-mascara.sql` | `ad9df05ac6dba993a4f00768e8f7ecfb5cb5ad1be2c1db62222dfa5ada574917` | script dos 97 testes, gerado a partir do `bloco4.sql` |
| `teste-mascara-resultado.md` | `f0d0ee39f2e5288a8b44b7270b6f17ea2ffda2a397f0417e6acf1fa0c92da9a9` | matriz completa dos 97 casos |

**Blocos 1, 2 e 3.** Não mudaram desde a revisão 2. A última gravação dos três é anterior à entrega da revisão 2 (20:07 UTC). Os bytes também são iguais aos das cópias validadas na revisão 3: os SHA-256 foram conferidos no início desta rodada e não mudaram.

**Bloco 4, por que existe uma revisão 4.** Ao ampliar os testes como pedido (combinações, maiúsculas, URLs codificadas e padrões próximos), a revisão 3 **falhou em 14 dos 97 casos**, e em 10 deles um segredo fictício aparecia na saída:

| Caso | Condição | Falha da revisão 3 |
|---|---|---|
| C01 | Bearer concatenado (`'Bearer '\|\|'valor'`) | o valor depois de `\|\|` vazava |
| U01, U03, U05, U06 | separadores codificados (`%3D`, `%3A`, `%20`, `%22`) | token, Bearer e apikey codificados vazavam |
| U02 | usuário e senha em URL codificada (`%3A%2F%2F…%40`) | a senha vazava |
| W02, W03 | webhooks Discord e Telegram (segredo no caminho) | o token do caminho vazava |
| W04, W05 | chaves `sk-proj-` e `sk-ant-` | vazavam |
| W01 | webhook Slack | era mascarado só por acaso (sequência longa) e destruía o domínio |
| Q05, Q07, E02 | nomes longos de função e `re_` dentro de palavra | eram apagados sem necessidade |

As mudanças são só de máscara e de detector. O escopo das consultas não mudou: mesmas tabelas, mesmos filtros (`auto-checkout`, `ops-push`), mesmas colunas e o mesmo limite de 20 execuções. A única mudança de saída é que `url_sem_parametros` também passa pela máscara. Na revisão 3 ela só removia `usuario:senha@` e não protegia segredos no caminho da URL, como em webhooks.

O conteúdo bruto está nos arquivos `.sql` anexados. Eles foram gravados direto em disco, sem passar pelo documento, então a interface não introduziu nenhuma reformatação nem escape.

## 2. SQL exato da máscara, na ordem de execução

As chamadas `regexp_replace` são aninhadas. A mais interna roda primeiro, e no arquivo as expressões aparecem de cima para baixo na mesma ordem em que rodam: M1, M1b, M2, M3a, M3b, M3c, M4, M5, M6a, M6b, M7 e, por último, M5b. Trecho copiado byte a byte do `bloco4.sql` (linhas 46 a 98):

```sql
mascarados as (
  select t.tipo, t.chave, length(t.original) as tamanho_original,
         regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           coalesce(t.original, ''),
           -- M1: credenciais em URL (esquema://usuario:senha@host)
           '(://)[^/@[:space:]"'']+@', '\1[omitido]@', 'g'),
           -- M1b: o mesmo em URL codificada (%3A%2F%2Fusuario%3Asenha%40host)
           '(%3[Aa]%2[Ff]%2[Ff])[^/@[:space:]"''&?#]+%40', '\1[omitido]%40', 'g'),
           -- M2: JWT completo (cabeçalho.carga.assinatura)
           'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*', '[omitido:jwt]', 'g'),
           -- M3: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack, AWS, Google, SendGrid, Resend, OpenAI/Anthropic)
           '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+', '[omitido:chave]', 'g'),
           'A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}', '[omitido:chave]', 'g'),
           -- M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)
           '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]"''?#&]+', '\1[omitido]', 'g'),
           -- M4: esquemas de autorização (Bearer / Basic), também com espaço codificado (%20 ou +)
           --     e com concatenação literal ('Bearer ' || 'valor')
           '(bearer|basic)([[:space:]]|%20|[+])+(''[[:space:]]*[|][|][[:space:]]*'')?[^[:space:]"'',;}&]+', '\1 [omitido]', 'gi'),
           -- M5: pares nome=valor, nome: valor, nome := valor ou nome => valor cujo NOME contém auth, token, secret,
           --     key, pass, pwd, signature, cookie, session ou credential (cabeçalhos, JSON, query string, conninfo),
           --     inclusive com separador codificado (%3D, %3A)
           '(^|[^A-Za-z0-9_])([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*(%22|")?''?[[:space:]]*(:=|=>|[:=]|%3[Dd]|%3[Aa])([[:space:]]|%20)*)("[^"]*"|''[^'']*''|[^[:space:],&;}"'')]+)',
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
           when m.tipo like 'config%' and m.chave ~* '(secret|jwt|key|password|token)'
             then '[omitido: nome de parâmetro sensível]'
           when (m.mascarado ~* 'eyJ[A-Za-z0-9_-]{8,}'
            or m.mascarado ~* '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)'
            or m.mascarado ~* '[[:<:]]sk-[A-Za-z0-9_-]{20,}'
            or m.mascarado ~* '(bearer|basic)([[:space:]]|%20|[+])+[A-Za-z0-9]'
            or m.mascarado ~* '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]'
            or m.mascarado ~* '[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*(%22|")?''?[[:space:]]*(:=|=>|[:=]|%3[Dd]|%3[Aa])([[:space:]]|%20)*(%22|["''])?[A-Za-z0-9]'
            or m.mascarado ~* '://[^/@[:space:]]+:[^/@[:space:]]+@'
            or m.mascarado ~* '%3[Aa]%2[Ff]%2[Ff][^/@[:space:]]+%3[Aa][^/@[:space:]]+%40'
            or m.mascarado ~* '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]'
            or m.mascarado ~* '''[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*''[^''[]')
             then '[omitido: possível segredo não mascarado com segurança]'
           else m.mascarado
         end as texto_seguro
  from mascarados m
```

As entradas de `brutos`, que passam todas pela mesma cadeia, são:
- `comando`, de `cron.job.command`;
- `url`, a URL extraída do comando e cortada antes de `?`, `#` e aspas;
- `retorno`, de `cron.job_run_details.return_message`;
- `config_banco_papel`, de `pg_db_role_setting`;
- `config_pg_settings`, de `pg_settings` com nome `pgrst.*`.

Q13a, Q13b e Q15c só exibem `texto_seguro`. Nenhum campo de texto livre sai sem passar pela cadeia.

## 3. Como cada padrão identifica o segredo

| Passo | O que reconhece | Como reconhece | Substitui por |
|---|---|---|---|
| M1 | `esquema://usuario:senha@host` | tudo entre `://` e `@` sem `/`, espaço ou aspas | `://[omitido]@` |
| M1b | o mesmo em URL codificada | `%3A%2F%2F` … `%40` | `%3A%2F%2F[omitido]%40` |
| M2 | JWT | `eyJ` + base64url + `.` + base64url + `.` + assinatura (o ponto é `[.]`, sem barra) | `[omitido:jwt]` |
| M3a | prefixos fixos | `sb_secret_`, `sb_publishable_`, `sbp_`, `sk_live_`, `sk_test_`, `rk_*`, `pk_*`, `whsec_`, `ghp_`, `gho_`, `ghs_`, `github_pat_`, `glpat-`, `xoxb-` e semelhantes, seguidos do corpo da chave | `[omitido:chave]` |
| M3b | formatos com estrutura | AWS `AKIA`/`ASIA` + 16; Google `AIza` + 35; SendGrid `SG.x.y`; Resend `re_` + 16 e `sk-` + 20, ambos no início de palavra (`[[:<:]]`) | `[omitido:chave]` |
| M3c | webhooks com segredo no caminho | `hooks.slack.com/services/`, `discord.com/api/webhooks/`, `api.telegram.org/bot` | mantém o domínio e o caminho fixo; o resto vira `[omitido]` |
| M4 | `Bearer`/`Basic` | a palavra, depois espaço, `%20` ou `+`, aceitando a concatenação `' \|\| '`, e depois o valor | `Bearer [omitido]` |
| M5 | pares nome e valor | nome que contém auth, token, secret, key, pass, pwd, signature, cookie, session ou credential; separador `=`, `:`, `:=`, `=>`, `%3D` ou `%3A`; valor entre aspas ou até o próximo delimitador | `nome=[omitido]` |
| M6a/M6b | opacos longos | 40 ou mais caracteres base64 ou base64url com ao menos um dígito (exigido por lookahead) | `[omitido:longo]` |
| M7 | hex longo | 32 ou mais dígitos hexadecimais | `[omitido:hex]` |
| M5b | `jsonb_build_object('nome', 'valor')` | nome sensível entre aspas simples, vírgula e valor entre aspas simples | `'nome', '[omitido]'` |

Os padrões de nome usam a flag `gi`, que não distingue maiúsculas. Os prefixos usam `g`, que distingue: um prefixo grafado fora do padrão (`SB_SECRET_`, `Sk_Live_`) não é mascarado e cai no detector residual, que não distingue maiúsculas e omite o campo inteiro.

## 4. Como o PostgreSQL lê `\1` e `\2` com `standard_conforming_strings = on`

Com `on`, que é o padrão do PostgreSQL desde a versão 9.1 e também o do Supabase, a barra invertida dentro de `'...'` é um caractere comum. O literal `'\1[omitido]@'` chega ao `regexp_replace` com a barra intacta, e a função lê `\1` como "o texto capturado pelo 1º grupo entre parênteses". Exemplo verificado: `regexp_replace('https://u:FAKE@h', '(://)[^/@]+@', '\1[omitido]@')` devolve `https://[omitido]@h`. Em M5, `\1` é o caractere anterior ao nome e `\2` é o nome com o separador. O valor fica no grupo 7, que não é reaproveitado. Nas expressões de busca não há barra invertida: ponto literal é `[.]`, espaço é `[[:space:]]` e limite de palavra é `[[:<:]]`.

Também testei o caso `off`. Os 97 casos rodaram com `standard_conforming_strings = off`. O PostgreSQL emitiu 6 avisos (`nonstandard use of escape`) e lê `'\1'` como o caractere de controle 0x01. A cadeia continua mascarando, mas apaga também o trecho que deveria preservar. Resultado: **nenhum segredo apareceu em nenhum dos 97 casos**, e 10 casos perderam estrutura útil (por exemplo, `https://[omitido]` em vez de `https://hooks.slack.com/services/[omitido]`). O bloco 4 mostra o valor real dessa configuração em Q15c (`standard_conforming_strings`).

## 5. Falsos positivos e textos legítimos

- A máscara troca **apenas o valor**. Nomes de cabeçalho, domínios, caminhos de função, `Content-Type`, UUIDs com hífen, SQL, agenda e mensagens de erro sem segredo saem idênticos: são os 26 casos N e Q, todos INALTERADOS.
- Alguns textos parecidos com segredo são mascarados a mais. A decisão foi preferir mascarar a mais. Esses casos estão documentados como F01–F06: `basic plan`, `monkey=…`, `author_id=…`, UUID sem hífen de 32 hex, identificador longo com dígito, e o literal `'Bearer '` antes de uma leitura do Vault. Neste último caso a leitura do Vault (`vault.decrypted_secrets … 'service_key'`) continua visível.
- O tamanho original de cada texto fica em `tamanho_original_do_comando`, `tamanho_original_do_retorno` e `tamanho_original_do_valor`, para mostrar que o conteúdo existia.

## 6. Quando o segredo não é reconhecido ou não dá para mascarar com segurança

- **Vestígio depois da máscara.** O detector residual (o `case` em `seguros`) procura JWT parcial, qualquer prefixo conhecido em qualquer grafia, `Bearer`/`Basic` seguido de valor, par com nome sensível ainda com valor, URL com `usuario:senha@` (normal ou codificada), webhook com caminho e `'nome sensível', 'valor'`. Se achar qualquer um, **o campo inteiro é trocado** por `[omitido: possível segredo não mascarado com segurança]`. Testado em P35, P36, V04 e V07.
- **Configuração com nome sensível.** Quando o nome contém secret, jwt, key, password ou token, o valor nem é processado: sai `[omitido: nome de parâmetro sensível]`.
- **Toda omissão informa o motivo**, com texto próprio, e mantém o tamanho original. Nenhum campo some em silêncio.
- **Limite real.** Um segredo curto, sem nome sensível ao lado, sem prefixo conhecido e sem estrutura (E01), ou uma sequência longa sem nenhum dígito (E02), não é distinguível de texto comum. Esses dois casos saem como estão e foram mantidos na matriz como limitação conhecida, não como aprovação de segurança.

## 7. Testes (resumo; matriz completa em `teste-mascara-resultado.md`)

Foram 97 casos, todos com valores fictícios, e **97 de 97 se comportaram como o esperado**. O resultado esperado de cada caso foi escrito antes da execução. A revisão 3 atingia 83 de 97.

| Grupo | Casos | Esperado |
|---|---|---|
| P01–P36 (originais: JWT, Bearer, apikey, sb_*, Stripe, GitHub, AWS, Google, parâmetros de URL, URL de conexão, conninfo, return_message, opacos, Basic, `:=`, `=>`, cookie e a rede de segurança) | 36 | 34 MASCARADO, 2 OMITIDO |
| N01–N10 (originais, legítimos) | 10 | INALTERADO |
| C01–C06 (combinações, vários segredos e segredo repetido) | 6 | MASCARADO, sem nenhum dos segredos |
| V01–V08 (maiúsculas e minúsculas) | 8 | 6 MASCARADO, 2 OMITIDO |
| U01–U07 (URLs codificadas) | 7 | MASCARADO |
| W01–W06 (webhooks, `sk-proj-`, `sk-ant-`, `re_`) | 6 | MASCARADO |
| Q01–Q16 (padrões próximos que não devem mudar) | 16 | INALTERADO |
| F01–F06 (falsos positivos aceitos) | 6 | MASCARADO, sem perder o trecho útil indicado |
| E01–E02 (limitação: não reconhecível) | 2 | INALTERADO |

## 8. Revalidação do pacote (PostgreSQL 16.15 local, descartável, `default_transaction_read_only = on`)

| Bloco | Banco de teste | Resultado |
|---|---|---|
| 1 | t3 e postgres | sem erro, 10 linhas |
| 2 | postgres (stubs das funções) | sem erro, 2 linhas; em t3, que não tem as funções, sem erro e 0 linhas |
| 3 | t3 (stubs das tabelas) | sem erro, 6 linhas |
| 4 | t3 (stubs de `cron.job` e `cron.job_run_details` com segredos fictícios) | sem erro, 4 linhas: Q13a, Q13b, Q13c, Q15c |

- **Campos de Q13a:** jobid, jobname, schedule, active, database, username, tamanho_original_do_comando, url_sem_parametros e comando.
- **Campos de Q13b:** runid, jobname, status, start_time, end_time, tamanho_original_do_retorno e retorno.
- **Campos de Q13c:** jobname, status, execucoes e maior_duracao.
- **Q15c:** os 4 grupos (banco e papel, sessão, `pg_settings`, e a ressalva "fora do alcance do SQL" sobre a configuração externa do PostgREST).
- **Busca de segredos no resultado do bloco 4:** nenhum dos valores fictícios semeados (FAKE…, `segredo123`, JWT, `sb_secret_`) aparece. A URL do cron sai sem query string e sem credenciais: `https://abcd.supabase.co/functions/v1/auto-checkout-scan`, `https://[omitido]@abcd.supabase.co/…` e `https://hooks.slack.com/services/[omitido]`.
- **Comandos de escrita:** fora de comentários e literais, nenhum dos 5 arquivos contém INSERT, UPDATE, DELETE, MERGE, ALTER, CREATE, DROP, TRUNCATE, GRANT, REVOKE, COPY, CALL, DO, SET, EXECUTE, `nextval`/`setval` ou chamadas de rede. Cada arquivo é **uma única instrução**, que começa com `select` ou `with`.
- **Confirmação do modo somente leitura:** um `insert` nessa mesma sessão foi recusado com `cannot execute INSERT in a read-only transaction`.

## 9. Limitações que permanecem

1. Segredos sem nome, sem prefixo e sem estrutura reconhecível (E01, E02) não são detectáveis por expressão regular. O que reduz o risco: o comando típico dos crons do projeto usa cabeçalhos com nome (`Authorization`, `apikey`), que são cobertos.
2. Os falsos positivos F01–F06 escondem um pouco de texto legítimo. O tamanho original fica registrado.
3. Prefixos de provedores fora da lista só são mascarados se estiverem ao lado de um nome sensível ou forem longos (40+ caracteres com dígito).
4. O teste usa stubs locais de `cron.job` e `cron.job_run_details`. O pg_cron do Supabase tem as mesmas colunas usadas (`jobid`, `jobname`, `schedule`, `active`, `database`, `username`, `command`, `runid`, `status`, `return_message`, `start_time`, `end_time`), mas a execução real só acontece quando o titular rodar o bloco.
5. Se o editor negar acesso ao esquema `cron`, o bloco 4 falha inteiro com erro de permissão (esperado e documentado). Os blocos 1 a 3 continuam valendo.
6. A configuração externa do PostgREST (variáveis de ambiente e painel) continua invisível ao SQL, como Q15c avisa.

## 10. Confirmações

- **Nenhuma consulta foi executada em produção.** Tudo rodou num PostgreSQL 16 local e descartável.
- **Nenhum dado nem configuração de produção foi alterado.**
- **Nenhuma branch, commit, PR ou migration foi criada**, e nada foi publicado no GitHub ou no Lovable.
- **H3-b.1 e H3-b.2 continuam sem início.** O diagnóstico original não foi alterado.
- Este relatório não declara o pacote aprovado.
