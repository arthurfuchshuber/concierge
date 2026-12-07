# Pacote H3-b · Relatório técnico da revisão 7 (para nova auditoria independente)

**Situação: não aprovado.** O pacote só pode ser usado em produção depois da auditoria independente e de autorização do titular. Nada nesta revisão rodou em produção, nenhum dado real do Lovable foi lido e todos os testes usaram valores fictícios.

## 0. Commits desta revisão (branch `auditoria/h3b-coleta`)

| Commit | Conteúdo |
|---|---|
| `0befb38` | Congelamento 1, antes de qualquer mudança no motor: 94 casos novos (`casos-teste-r7.tsv`), o resultado esperado dos 157 casos no modo SQL (`esperado-157-modo-sql.tsv`), a fixture complementar, os segredos semeados e os trechos que devem aparecer. |
| `c7f3389` | Congelamento 2: 11 casos complementares (A01–A04, T31–T35, S37, S38), publicados antes da correção correspondente. |
| `4ea02b0` | Congelamento 3: 4 casos de comentário de linha (X11–X14), publicados antes de rodar os testes com o ajuste. |
| commit desta entrega | Motor da revisão 7, os quatro blocos, os scripts, as saídas reais, a matriz, este relatório e os SHA-256. |

**Ordem real dos fatos.** O relatório conta a sequência como ela aconteceu, inclusive o que deu errado.

1. Depois do congelamento 1, implementei o modo SQL. Rodei os quatro blocos com a fixture antes da bateria de casos, e isso mostrou três problemas:
   - **Vazamento:** em `v_api_key text := 'FAKEfixR7a'` o tipo fica entre o nome e o separador, e o literal escapava. Isso acontece também no modo texto da revisão 6.
   - **Falso positivo preexistente na Q4:** `authenticated=w/postgres` saía como `authenticated=[omitido]` desde a revisão 6, e o relatório anterior não registrou.
   - **Separador lido errado:** em `credentials_released_at := NULL` o separador era lido como `:` e o `=` entrava como valor. Os casos S04 e S05, já congelados, cobriam isso.
2. Congelei os casos dos dois primeiros problemas (commit `c7f3389`) e só depois os corrigi.
3. A primeira execução da bateria inteira deu 419 de 419.
4. A inspeção do repositório mostrou uma divergência: `ai_cost_open_attempt` ia para o modo texto por causa de um comentário em prosa.
5. Ao revisar a regra de comentário, encontrei um defeito meu. A detecção de comentário com número ímpar de aspas não funcionava, porque montei um fim de linha como sequência e não como alternativa. Nenhum caso congelado cobria isso.
6. Congelei X11–X14 (commit `4ea02b0`), corrigi as duas coisas e rodei tudo de novo: 423 de 423.

## 1. O que mudou em relação à revisão 6 (ver `diff-revisao6-para-revisao7.diff`)

As consultas dos quatro blocos não mudaram. Mudaram só o motor de proteção (igual nos quatro) e as colunas de controle.

### 1.1 Dois modos de leitura

- **Modo texto.** É a cadeia M1..M8 e o detector residual da revisão 6, byte a byte (`build7.py` confere isso com `assert`), com um único passo novo no fim: **M5d**, para a declaração `nome tipo := literal`, e a regra residual correspondente. Vale para todo campo que não é código SQL: comando e retorno dos crons, jobname, schedule, database, username, configurações, nomes, rótulos etc.
- **Modo SQL.** Vale para os campos `definicao` (Q5, Q6, Q8a), `qual` e `with_check` (Q1), `indexdef` (Q8b) e `column_default` (Q9). O campo só entra nesse modo se a estrutura de literais puder ser lida com segurança (ver 1.2). Regras:
  - **Separação entre código e literal.** É feita pela paridade de aspas simples antes de cada ponto, com lookbehind `^[^']*('[^']*'[^']*)*`. `''` (aspas dobradas) não muda a paridade.
  - **Valor sem aspas no código.** Se for expressão do SQL, não é segredo, porque um segredo só pode ser escrito em SQL como literal. Contam como expressão: identificador em minúsculas, inclusive qualificado (`v.lease_token`); palavra-chave (`NULL`, `CASE`, `ANY`, `NEW`...); função ou qualificador em maiúsculas seguido de `(` ou `.`; número de até 5 dígitos; `$n`; parêntese. Qualquer outro valor sem aspas é mascarado: maiúsculas e minúsculas misturadas, maiúsculas com dígito, palavra só de maiúsculas que não é palavra-chave, número de 6 ou mais dígitos. Regra S5d.
  - **Valor entre aspas no código.** Com nome **forte** (último componente `key`, `apikey`, `token`, `secret`, `password`, `passwd`, `pass`, `pwd`, `cookie`, `signature`, `credential(s)`, `jwt` ou `auth`; ou o nome inteiro `authorization`, `x-authorization` ou `proxy-authorization`), o valor é sempre mascarado (S5a). Com nome sensível que não é forte, o valor é mascarado, exceto quando é valor de enum: só minúsculas e `_`, ou vazio (S5b).
  - **Dentro de literal.** Conninfo, URL e JSON dentro de literal são tratados como no modo texto: qualquer valor depois de nome sensível e separador é mascarado (S5c).
  - **Declaração PL/pgSQL.** `nome [constant] tipo [(n)] [[]] [not null] (:= | = | default)` é reconhecida.
  - **Separador do modo SQL.** `:=`, `=>`, `=` (sem `>` depois), `:` (sem `:` nem `=` depois) e `DEFAULT`.
  - **Pares `jsonb_build_object('nome', 'valor')`.** Com nome forte, qualquer valor é mascarado. Com nome sensível, o valor é mascarado exceto se for enum. Também com aspas dobradas dentro de literal (`EXECUTE`).
  - **S6a (sequência longa).** Igual à M6a, mas não age em identificador minúsculo formado por trechos de até 12 caracteres separados por `_` ou `-`, como snake_case ou `project--<UUID>`.
  - **S8 (literal opaco).** Literal de 24 ou mais caracteres só é mascarado se tiver um trecho **contínuo** de 16 ou mais letras e dígitos (`+ / =` incluídos) com pelo menos uma letra e um dígito. UUID, nomes, versões e enums têm trechos curtos e ficam.
  - **Detector residual próprio.** Segue as mesmas regras de contexto e, em caso de dúvida, omite o campo inteiro (exemplo: T13).
  - **Comum aos dois modos.** M1, M1b, M2, M3a, M3b, M3c, M4, M5e, M6b e M7, mais os demais detectores residuais (prefixos, JWT, Bearer, URL com credencial, letra codificada, webhooks).
- **Modo ACL.** Vale só para `acl_explicita_texto` da Q4, e só se o texto seguir exatamente a gramática `papel=privilégios/concedente`: papéis com letras, dígitos, `_` e `-`; privilégios só com as letras do PostgreSQL. Nesse caso o texto sai intacto. Qualquer outra coisa vai para o modo texto (A04).

### 1.2 Quando um campo SQL volta ao modo texto (com o motivo na saída)

- aspas simples em número ímpar;
- barra invertida antes de aspas (`E'...\'...'`);
- `$tag$` além do par `$function$` externo do `pg_get_functiondef`;
- comentário de bloco `/* */`;
- comentário de linha fora de literal com aspas simples em número ímpar ou com nome sensível seguido de separador;
- identificador entre aspas duplas, fora de literal, com apóstrofo.

São as estruturas que tornariam errada a leitura por paridade. Em todas, o resultado é mais mascaramento, nunca menos.

### 1.3 Colunas de controle (todas as linhas dos quatro blocos)

- `textos_alterados_pela_mascara`
- `textos_omitidos_inteiros` (inclui os que a própria consulta omite, como os parâmetros sensíveis da Q15c)
- `campos_sql_lidos_por_contexto`
- `campos_sql_em_modo_texto`
- `textos_nao_exibidos_integralmente`: lista com caminho, modo, motivo e situação de **cada** texto que não saiu inteiro e de cada campo SQL que caiu para o modo texto

No bloco 2 (Q6), cada função traz `definicao_integral` (verdadeiro só se a definição saiu idêntica), `situacao_da_definicao` (`integral`, `mascarada em N trecho(s): não é a definição integral` ou `omitida inteira...`), `modo_da_definicao` e `motivo_do_modo_texto`, além de nome, argumentos, configuração, security definer, volatilidade e tamanho original. Uma definição com qualquer `[omitido]` nunca aparece como integral.

## 2. Testes executados e reproduzíveis

Ambiente: PostgreSQL 16.15 local e descartável, bancos UTF-8, sessão com `default_transaction_read_only = on`. Cada teste rodou com `standard_conforming_strings = on` e de novo com `off`. Scripts: `runtests.sh` (casos e inspeção) e `runblocks.sh` (blocos).

| # | Teste | Resultado ON | Resultado OFF | Arquivos |
|---|---|---|---|---|
| 1–2 | 157 casos anteriores no modo texto, com o esperado original | 157/157 | 157/157 | `resultado-execucao-on.csv`, `-off.csv` |
| 1–2 | os mesmos 157 num campo SQL, com `esperado-157-modo-sql.tsv` | 157/157 | 157/157 | idem |
| 1–2 | 94 + 11 + 4 casos novos (classe, segredo ausente, trechos preservados e modo) | 109/109 | 109/109 | idem; matriz em `teste-mascara-resultado.md` |
| 3–4 | quatro blocos completos com as duas fixtures | sem erro e sem aviso (stderr vazio) | idem | `saida-bloco{1..4}-{on,off}.csv/.err` |
| 5 | 32 segredos semeados (27 + 5) nas saídas dos blocos | 0 encontrados | 0 encontrados | `verificacao-blocos.md` |
| 6 | inspeção do repositório: 133 funções e 307 políticas | 440 de 440 intactos | 440 de 440 intactos | `inspecao-repositorio-saida-{on,off}.csv`, `inspecao-falsos-positivos.md` |
| 7 | trechos legítimos da Q6 (`devem-aparecer-r7.txt`) na saída do bloco 2 | 8 de 8 presentes | — | `verificacao-blocos.md` |
| 8 | erros e avisos | stderr com 0 bytes em todos os arquivos `.err` | idem | `*.err` |
| 9 | varredura de escrita: `scan.py` (léxica, sem literais e comentários) e `sqlparse` 0.6.1 (analisador independente) | nenhum comando de escrita ou controle; 1 instrução por arquivo; só `SELECT` | — | `verificacao-blocos.md` |
| 10 | motor igual nos quatro blocos | mesmo SHA-256 nos quatro (trecho entre os marcadores do motor) | — | `verificacao-blocos.md`; `mktest7.py` também confere |

**Equivalência entre ON e OFF**, sem afirmar mais do que os arquivos mostram:

- **Idênticos byte a byte:** `resultado-execucao-on.csv` e `-off.csv`; `inspecao-repositorio-saida-on.csv` e `-off.csv`; `saida-bloco1/2/3-on.csv` e `-off.csv`.
- **Diferentes:** `saida-bloco4-on.csv` e `-off.csv`. A única diferença, conferida por script, está na linha Q15c: o valor relatado de `standard_conforming_strings` (`on` ou `off`) e, por consequência, `tamanho_caracteres` (1215 contra 1216). Tirando esse valor, as saídas são equivalentes. A diferença é esperada, porque a Q15c relata a configuração da sessão.
- **Correção do relatório da revisão 6.** Ele dizia que as saídas eram iguais em ON e OFF. Isso valia para os CSVs dos testes e para os blocos 1 a 3. O bloco 4 já diferia pelo mesmo motivo, e os SHA-256 publicados eram diferentes.

## 3. Inventário de exposição (todos os campos de texto exportados)

| Bloco | Campos de texto | Modo | Observação |
|---|---|---|---|
| 1 | Q1 `qual`, `with_check` | SQL | expressões das políticas |
| 1 | Q5 `definicao` (gatilhos), Q8a `definicao` (restrições), Q8b `indexdef`, Q9 `column_default` | SQL | — |
| 1 | Q4 `acl_explicita_texto` | ACL | gramática estrita; senão, texto |
| 1 | demais (tabela, nome da política, papéis, privilégios, colunas, tipos, nomes de função e argumentos) | texto | — |
| 2 | Q6 `definicao` | SQL | com situação e modo por função |
| 2 | Q6 `funcao`, `argumentos`, `volatilidade`, `configuracao` | texto | — |
| 3 | todos (kind, status, categoria, datas como texto, fuso) | texto | — |
| 4 | Q13a `comando`, `url_sem_parametros`, `jobname`, `schedule`, `database`, `username`; Q13b `jobname`, `status`, `retorno`; Q13c `jobname`, `status`; Q15c todos os textos | texto | a Q15c ainda omite pelo nome valores de parâmetro sensível |

Chaves de objetos JSON não passam pelo motor: são nomes de coluna e rótulos fixos das próprias consultas, nunca dados.

## 4. Propriedades verificadas por inspeção (não por teste)

- As consultas Q1–Q16 são as da revisão 2. O diff só mostra mudanças no cabeçalho, no motor e nas colunas de controle.
- A cadeia do modo texto é a da revisão 6 mais o passo M5d. `build7.py` compara o texto gerado dos 14 passos com o `build.py` da revisão 6 (`r6parts.py` é o trecho dele, sem alteração).
- Nenhum padrão do motor usa barra invertida. As substituições com referência de grupo usam `E'\\N'`. Os padrões com quebra de linha usam `chr(10)` e `chr(13)`.
- Os blocos são reproduzíveis: `python3 build7.py && python3 assemble7.py` gera os mesmos bytes.

## 5. Falsos positivos

**Corrigidos.** Os 30 itens da inspeção da revisão 6 (24 funções e 6 políticas) saem intactos, inclusive `authenticated`, `service_role`, `anon`, `credentials_released_*`, `city_key`, `lease_token`, `*_tokens`, `price_keys` e a URL `project--<UUID>`. Ver `inspecao-falsos-positivos.md`. Também deixaram de ser mascarados, no modo SQL: D03, D20, D22, F02, F03 e F06, que eram falsos positivos aceitos. O texto de ACL da Q4 também sai intacto.

**Que continuam, por decisão de segurança:**

- **Modo SQL:**
  - nome forte com valor de enum (L13: `_permission_key := 'operation_edit'` é mascarado);
  - hexadecimal de 32 ou mais caracteres (L12);
  - `'Bearer ' || variável` (T18, F05: perde só o literal).
- **Modo texto:** todos os da revisão 6 (F01–F06; L14: UUID literal num campo de texto livre) e `lease_token = p_token` num campo de texto livre (X09).
- **Campos SQL que caem para o modo texto:** voltam a ter os falsos positivos do modo texto, e isso aparece em `campos_sql_em_modo_texto` e `textos_nao_exibidos_integralmente`. No repositório isso acontece com 4 políticas geradas dinamicamente com `%I` (aspas ímpares), que mesmo assim saem intactas.

## 6. Perda de visibilidade

- **No repositório (main `4e55162`):** nenhuma. As 440 definições e expressões saem intactas, 436 no modo SQL e 4 no modo texto.
- **Na fixture:** só as funções e políticas que têm segredo fictício perdem trechos, e cada uma aparece como não integral.
- **Em produção, ainda não sabemos.** As funções podem diferir do repositório (Q6 serve justamente para isso). Uma definição com comentário que tenha aspas ímpares ou `nome=valor`, `/* */` ou `$tag$` interna cai para o modo texto e pode perder trechos. Ela vem marcada como **não integral**, com o motivo. Nesse caso, a definição precisa ser lida de outra forma, autorizada à parte, antes de qualquer conclusão sobre ela.

## 7. Limitações conhecidas

- **E01, E02, E03** (revisão 6, modo texto, inalterados): segredo curto sem nome nem prefixo; sequência longa sem dígito; literal secreto antes do nome sensível.
- **E05:** no modo SQL, nome sensível que não é forte, com valor só de minúsculas e `_` (`v_auth_hint := 'sunshinepass'`), não é mascarado.
- **E06:** literal opaco quebrado em trechos menores que 16 (`'aB3dE5fG7h-J9kL1mN3pQ_5rS7tU9v'`) não é mascarado.
- **E07:** no código SQL, valor sem aspas só de minúsculas (`password = hunterfake`) é tratado como identificador. Num SQL válido é mesmo uma coluna ou variável, mas o motor não valida a sintaxe.
- **E08:** sequência minúscula segmentada em trechos de até 12 não é mascarada por S6a nem S8.
- No modo SQL, um UUID usado como segredo sem nome sensível fica visível. Com nome sensível, é mascarado.
- Nome forte em camelCase (`apiKey`) é tratado como sensível, mas não forte: um valor de enum depois dele fica visível.
- Segredo partido em literais concatenados (`'abc' || 'def123'`): só o primeiro literal depois do nome é mascarado.
- A leitura de código × literal é feita por expressões regulares e paridade de aspas, não por um analisador SQL completo. As estruturas que quebrariam a paridade foram enumeradas (1.2) e mandam o campo ao modo texto. Uma estrutura não enumerada que inverta a paridade sem cair nesses casos tornaria a leitura errada. Não conheço nenhuma no SQL que o PostgreSQL devolve em `pg_get_functiondef`, `pg_get_expr`, `pg_get_triggerdef`, `pg_get_constraintdef` e `pg_get_indexdef`, mas isso não foi provado.
- O modo SQL confia no nome da chave (`definicao`, `qual`...) que as próprias consultas definem. Um texto que não é SQL e chegasse nessas chaves seria lido como código. Nos 157 casos rodados assim (grupo `157-sql`), nenhum segredo apareceu.

## 8. Riscos ainda não eliminados

- Todo o motor é heurístico: um formato de segredo não previsto, curto, sem prefixo e sem nome sensível, sai visível em qualquer modo.
- A configuração externa do PostgREST (variáveis de ambiente e painel) continua invisível ao SQL (Q15c).
- O conteúdo real de produção pode ter funções no modo texto ou omitidas. Isso só se descobre ao rodar, e o resultado vem identificado nas colunas de controle.
- A validação foi feita com fixtures fictícias e com o código do repositório, não com o catálogo de produção.

## 9. Condições necessárias para uma eventual coleta em produção

1. Aprovação da auditoria independente sobre este commit, com SHA-256 conferidos.
2. Autorização explícita do titular para rodar os quatro blocos (somente leitura) no editor SQL.
3. Antes de compartilhar qualquer saída, conferir em cada linha `textos_omitidos_inteiros`, `campos_sql_em_modo_texto` e `textos_nao_exibidos_integralmente`, e na Q6 `definicao_integral` e `situacao_da_definicao`.
4. Toda definição não integral é tratada como não auditada. A leitura dela exige um pedido à parte.
5. Se o bloco 4 falhar por permissão no esquema `cron`, o texto do erro já é a resposta.

## 10. Arquivos

- **Blocos:** `bloco1.sql`, `bloco2.sql`, `bloco3.sql`, `bloco4.sql`.
- **Gerar:** `build7.py` + `r6parts.py` (motor), `assemble7.py` (blocos), `mktest7.py` (teste), `mkinspecao7.py` (inspeção), `mkmatriz7.py` (matriz), `mkfp.py` (falsos positivos), `verifica7.py` (verificação dos blocos), `gen_casos.py`, `gen_complemento.py`, `gen_complemento2.py`.
- **Rodar:** `runtests.sh`, `runblocks.sh`, `scan.py`.
- **Casos congelados:** `casos-teste.tsv`, `esperado-157-modo-sql.tsv`, `casos-teste-r7.tsv`, `casos-teste-r7-complemento.tsv`, `casos-teste-r7-complemento2.tsv`, `CONGELAMENTO-R7.md`.
- **Fixtures:** `fixture-local.sql`, `fixture-local-r7.sql`, `segredos-semeados.txt`, `segredos-semeados-r7.txt`, `devem-aparecer-r7.txt`.
- **Saídas reais:** `resultado-execucao-{on,off}.csv`, `inspecao-repositorio-saida-{on,off}.csv`, `inspecao-repositorio-saida.r6.csv` (referência da revisão 6), `saida-bloco{1..4}-{on,off}.csv`, os arquivos `.err`.
- **Gerados das saídas:** `teste-mascara-resultado.md`, `inspecao-falsos-positivos.md`, `verificacao-blocos.md`.
- **Corpus do repositório:** `corpus-repositorio.tsv`.
- **Diff:** `diff-revisao6-para-revisao7.diff` (os quatro blocos).
- **Hashes:** `SHA256SUMS`, com todos os arquivos da pasta.

## 11. Confirmações

- Nada rodou em produção e nenhum dado real do Lovable foi acessado ou exportado.
- Não houve migration, merge, publicação no Lovable, agendamento ou automação, e o código da aplicação não foi alterado.
- H3-b.1 e H3-b.2 não foram iniciadas.
- Os testes usaram só credenciais fictícias.
- O pacote **não** está aprovado.
