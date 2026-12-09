# R10 · E1: analisador léxico em SQL puro + portões G1–G8, em modo sombra

Entrega para auditoria independente. Este relatório não declara nenhum critério aprovado: cada afirmação aponta
para o arquivo e o comando que a reproduzem. A aprovação da E0 e o escopo autorizado estão registrados à parte em
[`REGISTRO-APROVACAO-E0.md`](REGISTRO-APROVACAO-E0.md); a v5 não foi alterada.

**Revisão de auditoria 1 (09/12/2026).** Corrige a lacuna do G7 (`select ([)]`) e traz as análises pedidas para o
G5, o G6/`sb_frag` e o G8, em [`REVISAO-AUDITORIA-1.md`](REVISAO-AUDITORIA-1.md). Os números deste relatório foram
atualizados com a reexecução completa depois da correção. A E1 segue **pendente de aprovação independente**.

## 1. Base e branch

| Item | Valor |
|---|---|
| `main` no início (08/12/2026 17:11 UTC) | `c3eb67e7b91725b32ff3b97b7664c97e09f62311` |
| H3-a na base | `5cadf37` é ancestral de `c3eb67e` (`git merge-base --is-ancestor`) |
| Trabalho concorrente | nenhum PR aberto; nenhum `auditoria/` na `main`. Durante a E1 a `main` avançou para `23f8410` (PR #314, só código do app: `src/…`); nenhum arquivo em comum com esta entrega, sem conflito |
| Branch | `h3b-r10-e1-lexer-shadow` (criada de `c3eb67e`) |
| Commits | `c6f1512` casos congelados ANTES do código · `3753da1`/`4deb317` entrega de 08/12 · `d34ed61` casos de auditoria 1 congelados ANTES da correção · `42317a9` correção do G7 e análises · commit seguinte: reprodução e hashes |
| Escopo do diff | só `auditoria/h3b-r10-e1/` (conferido no `verifica-reproducao-e1.sh`) |
| Entradas usadas | pasta `auditoria/` do commit `2e59ed3` (v5); 23 arquivos conferidos por SHA-256 em `entradas-congeladas.sha256` |
| PR | nenhum (a autorização proíbe PR como se estivesse aprovada para integração) |

## 2. Arquitetura e arquivos

A sombra é um fragmento de CTEs SQL (`sombra-e1.sql`, 404 linhas). Ele consome
`entradas_sombra(id, texto, candidata, modo_residual)` e produz:

- `sb_diag(id, portao, modo, motivo, posicao, evidencia)`: um diagnóstico por portão acionado e por leitura;
- `sb_resultado(id, decisao, portoes, integridade_lexica, tokens_on, tokens_off, profundidade_max, diagnosticos)`,
  com `decisao` = `OMITIR` se qualquer portão acionou, senão `SEGUIR_E2` (significa só "o léxico não vê motivo para
  omitir"; não existe E2 e nada consome essa decisão).

Somente `SELECT`. Sem DDL, extensão, função criada, `set_config` ou `COLLATE`. Todo padrão com barra invertida está em
`E''` (o gerador recusa um literal comum com barra invertida), então o texto do fragmento independe de
`standard_conforming_strings`. Classes de caracteres explícitas (`[ \t\n\r\f\v]`, `[A-Za-z0-9_\u0080-\U0010FFFF]`),
sem `\s`/`\w`/`[[:alpha:]]`, então independe de locale.

| Arquivo | Papel |
|---|---|
| `sombra-e1.base.sql` | fragmento-fonte com o marcador `@@RESIDUOS@@` |
| `gera-sombra-e1.py` | gera `sombra-e1.sql`: copia byte a byte os 61 padrões do detector residual de `bloco4.sql` (r9, SHA-256 7a62cc5b…) como `sb_residuos` e faz a leitura estática das barras invertidas |
| `gen_casos_e1.py` → `casos-e1.jsonl` | 83 casos congelados no commit `c6f1512`, antes de qualquer código |
| `sombra_comum.py` | monta a consulta e roda o `psql` com `default_transaction_read_only=on` e scs on/off |
| `testa-casos-e1.py` | testes 1–8 sobre os 83 casos |
| `testa-regressao-e1.py` | teste 9: 1.949 entradas históricas |
| `testa-fuzz-e1.py` | testes 1, 2 e 8 sobre 4.000 textos aleatórios (semente 20261208) |
| `testa-g5-pg-e1.py` | teste 3: 107 literais confrontados com o próprio PostgreSQL |
| `mede-blocos-e1.py` | C13 e não interferência nos 4 blocos |
| `mutantes-e1.py` | teste 10: 31 mutantes |
| `gen_casos_e1_aud1.py` → `casos-e1-aud1.jsonl` | 18 casos complementares de auditoria 1 (G7), congelados em `d34ed61` antes da correção; linha de base antiga em `linha-de-base-aud1-4deb317.*` |
| `testa-delim-e1.py` | G7 exaustivo: 21.844 sequências de delimitadores contra uma pilha de referência |
| `analisa-g5-fp-e1.py`, `analisa-g6-e1.py` | análises da revisão de auditoria 1 (não alteram portões) |
| `gen_casos_e1_compl.py` → `casos-e1-compl.jsonl` | 5 casos complementares escritos após a 1ª execução dos mutantes (não cegos) |
| `verifica-reproducao-e1.sh` | reprodução completa |

**Isolamento.** A E1 não está ligada aos quatro blocos. Para medir C13, `mede-blocos-e1.py` monta em arquivos
separados (`sombra-bloco{1..4}.sql`) o prefixo de cada bloco, até a linha `-- ===== MOTOR DE PROTEÇÃO`, mais a sombra
sobre as folhas SQL. Esses arquivos são consultas de medição e não são blocos operacionais. Os quatro blocos foram
lidos e não foram alterados.

## 3. Analisador léxico e portões

**Léxico.** Usa `regexp_matches(texto, padrao, 'g') with ordinality`, com um padrão por entrada e por leitura: `on`
quando `standard_conforming_strings` está ligado, `off` quando desligado. A alternância POSIX escolhe o casamento mais
longo. As alternativas, em ordem:

- comentário de linha;
- comentário de bloco;
- `E''` com escapes;
- `U&''` e `U&""`;
- `B''`/`X''`;
- `''`/`N''`, que na leitura off aceita `\'`;
- uma alternativa por tag `$tag$` encontrada no texto (sem retrorreferência);
- `$function$`, `$n`, identificador com aspas, número, identificador e operador;
- `.` final, que garante a cobertura contígua.

Um segundo grupo captura literal, identificador ou comentário sem fechamento até o fim do texto e vira token de erro.
O identificador aceita `$`, exceto quando ele inicia `$function$`.

Tipos de token: espaco, comentario, literal, literal_dolar, delim_funcao, ident_aspas, ident_unicode, numero,
identificador, parametro, operador e, como erros, erro_aspa, erro_aspas_duplas, erro_dolar, erro_tag, erro_comentario,
erro_literal_aberto e erro_ident_aberto.

**Reconstrução.** `string_agg(tok order by n)` precisa ser igual a `texto`, nas duas leituras.

| Portão | Aciona quando | Motivos no diagnóstico |
|---|---|---|
| G1 | as sequências de tokens on e off diferem; registra o 1º token divergente | `leituras_divergentes` (leitura `on/off`) |
| G2 | texto nulo; token de erro; reconstrução diferente do texto | `texto_nulo`, `erro_*`, `reconstrucao_divergente` |
| G3 | comentário de bloco com `/*` interno (o PostgreSQL aninha; a regex não) | `comentario_aninhado` |
| G4 | `$function$` fora de {0, 2}; tag sem par | `delim_funcao_N`, `tag_sem_par` |
| G5 | `U&` com barra invertida; palavra `UESCAPE`; escape que não decodifica com segurança (`E''` nas duas leituras, `''`/`N''` na off): octal zero ou ≥128, `\x` sem dígito/zero/≥128, `\u` incompleto/zero/substituto, `\U` incompleto/zero/substituto/>10FFFF | `u&_com_escape`, `uescape`, `escape_*` |
| G6 | `\|\|` com operando não constante (identificador, parâmetro, `)`/`]` à esquerda, `(`/`[` à direita; até 2 casts pulados; constantes = NULL/true/false/número/`chr(<número>)`) ou `chr()` de variável, E um literal do mesmo grupo/segmento contém fragmento sensível da lista fixa `sb_frag`, ou é prefixo/parte (≥3) de um fragmento | `nome_sensivel_dinamico` |
| G7 | >262.144 bytes (não é lexado; integridade nula); >50.000 tokens; profundidade >64; parênteses/colchetes desbalanceados; fechamento de tipo diferente do último delimitador aberto (revisão de auditoria 1: equivale a uma pilha) | `tamanho`, `tokens`, `profundidade`, `profundidade_indefinida`, `delimitador_cruzado` |
| G8 | padrões do detector residual r9 (copiados byte a byte) casam na saída candidata, pelo `modo_residual`; ou modo inválido | `vestigio_residual`, `modo_residual_invalido` |

Cada diagnóstico traz `portao`, `leitura` (on/off/-), `motivo`, `posicao` (1ª posição em caracteres, quando há) e
`evidencia` (texto curto, sem copiar o literal: tipo de token, tamanho, contagem ou fragmentos casados). G9 não foi
implementado. Não há classificação de nomes, papel de coluna, decodificação semântica, árvore sintática nem R1–R8.

## 4. Matriz de testes, comandos e resultados

Comando único: `PSQL="runuser -u postgres -- psql" bash verifica-reproducao-e1.sh <auditoria/ de 2e59ed3>`.

| # | Teste exigido | Onde | Resultado |
|---|---|---|---|
| 1 | Reconstrução | 83 casos + 1.949 históricos + 4.000 aleatórios | todo texto lexado reconstrói exatamente: 80/83 casos com integridade true e 3 nulos por desenho (G2g texto nulo; G7e, G7g acima de 262.144 bytes, não lexados), 1.949/1.949 e 4.000/4.000 |
| 2 | Cobertura | idem; M06 (sem o `.` final) | sem perda em todos; M06 perde caracteres e o G2 acusa (ver 8) |
| 3 | Literais, escapes, `E''`, `U&`, dólar, concatenações | LX01–LX31, G5a–k, G6a–g; `g5-pg-e1.tsv` | 83/83; 107 literais: 49 rejeitados pelo PostgreSQL, todos com G5 ou G2 |
| 4 | Comentários simples/aninhados | LX, G3a–b, CB1 | 83/83 |
| 5 | Aspas incompletas | G2a–g | 83/83 |
| 6 | Nomes dinâmicos | G6a–g, CB2 + regressão (C07, C17, F05, R30, T18) | 83/83 |
| 7 | Limites | G7a–i (no limite passa, limite+1 aciona) | 83/83 |
| 8 | ON/OFF | sessão on e off, todos os conjuntos | saídas byte a byte iguais nos 83, nos 1.949 e nos 4.000; G1 coerente com a desigualdade de tokens em 4.000/4.000 |
| 9 | Casos adversariais/regressão congelados | 763 casos com campo SQL do oráculo v4 (R8–R10 v3) + 529 armazenadas + 217 funções + 440 do corpus | 1.949 entradas, 0 perda, 18 omissões (seção 5) |
| 10 | Mutantes por portão | `mutantes-e1.py` | 30/31 mortos; o vivo (M05) é equivalente (seção 8) |
| – | Complementares (pós-mutantes, não cegos) | `casos-e1-compl.jsonl` (CM1–CM5) | 5/5 |
| – | Complementares de auditoria 1 (G7, congelados antes da correção) | `casos-e1-aud1.jsonl` (A01–A12, V01–V06) | 18/18 (antes da correção: 7/18) |
| – | G7 exaustivo contra pilha de referência | `testa-delim-e1.py` | 21.844/21.844 (antes da correção: 306 malformadas sem G7) |

Saídas: `resultado-casos-e1-{on,off}.csv`, `regressao-e1-{on,off}.csv`, `resumo-regressao-e1.json`,
`resumo-fuzz-e1.json`, `resumo-g5-pg-e1.json`, `g5-pg-e1.tsv`, `resumo-blocos-e1.json`, `sombra-bloco*-tpol-*.csv`,
`resultado-mutantes-e1.json`.

## 5. Evidência de ausência de perda

- 1.949 entradas históricas: `integridade_lexica_false = []`, `integridade_lexica_null = 0` (`resumo-regressao-e1.json`).
- 4.000 textos aleatórios (alfabeto com aspas, `$`, barras, `U&`, `E'`, comentários, Unicode, quebras): `reconstrucao_exata = 4000`, `com_perda = []` (`resumo-fuzz-e1.json`).
- 98 campos SQL reais dos blocos 1 e 2 (tpol): integridade true em todos (`sombra-bloco{1,2}-tpol-*.csv`).

Omissões da sombra na regressão (só registradas, sem efeito na saída):

| Origem | Omitidos | Portões |
|---|---|---|
| armazenadas, funções, corpus-funcao | 0/529, 0/217, 0/133 | – |
| corpus-politica | 4/307 (corpus 230, 395, 396, 429) | G2: fragmentos de SQL dinâmico `%I` que não são SQL completo |
| casos-regressao | 9/575 | G6 C07, C17, F05, R30, T18; G5 Q10; G1+G2 Q16; G2 X07; G2+G3 R26 |
| casos R10 v1 | 4/64 (B01, B02, B03, B06) | G1, G2, G3, G5 |
| casos R9A | 1/49 (L2b) | G7 `profundidade_indefinida` (fragmento desbalanceado) |
| casos R10 v2, v3 | 0/58, 0/17 | – |

## 6. Desempenho (C13) por bloco

Mediana de 3 execuções, banco local `tpol` (objetos reais reproduzidos na R9A), PostgreSQL 16.

| Bloco | Leitura | R9 (s) | Sombra (s) | Total (s) | Razão | Campos SQL |
|---|---|---|---|---|---|---|
| 1 | on / off | 3,334 / 3,362 | 0,116 / 0,129 | 3,450 / 3,491 | 1,035 / 1,038 | 79 |
| 2 | on / off | 0,822 / 0,948 | 0,270 / 0,264 | 1,092 / 1,212 | 1,329 / 1,278 | 19 |
| 3 | on / off | 0,318 / 0,340 | 0,058 / 0,060 | 0,376 / 0,400 | 1,181 / 1,175 | 0 |
| 4 | on / off | 0,303 / 0,309 | 0,051 / 0,046 | 0,354 / 0,356 | 1,168 / 1,150 | 0 |

Medição de 09/12/2026, com a sombra já corrigida. A medição de 08/12 (antes da correção) teve razão máxima 1,331 e
total máximo 5,45 s. A comparação da saída da R9 com a R9A normaliza só os dois campos de data do dia do bloco 3
(ver `REVISAO-AUDITORIA-1.md` §4).

Limite do C13: razão ≤ 2 e total < 30 s. Medido apenas no volume local. Os blocos 3 e 4 não têm campos SQL no tpol,
e o volume de produção é desconhecido. A regressão de 1.949 entradas (≈ 132 mil tokens) roda em 11–13 s por sessão,
o que dá uma ordem de grandeza para volumes maiores.

## 7. ON/OFF

- A sessão em scs on e a sessão em off produzem saídas idênticas byte a byte nos 83 casos, nos 1.949 e nos 4.000.
  Isso é esperado, porque o fragmento calcula as duas leituras explicitamente e não depende da configuração da
  sessão.
- Toda divergência entre as leituras aciona o G1: no fuzz, `g1_incoerente = []`. Assim, não há divergência ON/OFF
  sem o tratamento do G1.

## 8. Mutantes

Comando: `python3 mutantes-e1.py`. Cada mutante troca um trecho de `sombra-e1.sql` e roda 106 casos (83 congelados,
5 CM e 18 de auditoria 1) e a regressão de 1.949 entradas, na sessão on. "Morto" significa que alguma linha de
resultado mudou em relação à execução sem mutação: decisão, portões, integridade, tokens ou diagnóstico.

**Resultado: 30 de 31 mortos** (`resultado-mutantes-e1.json`). Há pelo menos um mutante por portão, mais mutantes
do lexer e da decisão. M29–M31 são os da correção do G7.

| Mutante | Resultado | Linhas diferentes (casos / regressão) |
|---|---|---|
| M01 G1 removido | morto | 4 / 2 |
| M02 leitura off igual à on (lexer) | morto | 4 / 2 |
| M03 G2 sem literal/identificador aberto | morto | 7 / 9 |
| M04 G2 sem texto nulo | morto | 1 / 0 |
| M05 G2 sem conferência de reconstrução | **vivo** | 0 / 0 |
| M06 lexer sem a alternativa final (perde caracteres) | morto | 47 / 1810 |
| M07 G3 removido | morto | 3 / 2 |
| M08 G4 aceita um $function$ | morto | 1 / 0 |
| M09 G4 sem tag sem par | morto | 5 / 0 |
| M10 G5 sem UESCAPE | morto | 2 / 0 |
| M11 G5 sem U& com escape | morto | 1 / 2 |
| M12 G5 sem escapes que não decodificam | morto | 8 / 0 |
| M13 G5 aceita \u substituto | morto | 1 / 0 |
| M14 G5 aceita byte cru \x | morto | 1 / 0 |
| M15 G6 removido | morto | 9 / 5 |
| M16 G6 só olha o operando à direita | morto | 3 / 1 |
| M17 G6 sem chr() de variável | morto | 1 / 0 |
| M18 G6 só fragmento contido (sem prefixo parcial) | morto | 7 / 0 |
| M19 G7 profundidade 65 | morto | 1 / 0 |
| M20 G7 50.001 tokens | morto | 1 / 0 |
| M21 G7 262.145 bytes | morto | 2 / 0 |
| M22 G7 sem profundidade indefinida | morto | 3 / 1 |
| M23 G8 removido | morto | 3 / 0 |
| M24 G8 aceita modo residual inválido | morto | 2 / 0 |
| M25 lexer sem o grupo de não fechados | morto | 1 / 0 |
| M26 identificador absorve $function$ | morto | 0 / 81 |
| M27 decisão segue quando só o G8 acionou | morto | 5 / 0 |
| M29 G7 sem delimitador cruzado | morto | 11 / 0 |
| M30 G7 nível só pela profundidade (sem +1 no fechamento) | morto | 14 / 67 |
| M31 G7 aceita [ fechado por ) | morto | 8 / 0 |
| M28 lexer com perda E sem conferência de reconstrução | morto | 47 / 1810 |

**Sobreviventes e como foram tratados.**

- **1ª execução da entrega de 08/12 (25/28; saída em `mutantes-e1-1a-execucao.txt`).** Sobreviveram:
  - M17 e M24: eram lacunas de teste, cobertas pelos 5 casos complementares CM1–CM5 (escritos depois, não cegos).
  - M05 (G2 sem a conferência de reconstrução): é equivalente enquanto o lexer cobre todo caractere, o que a
    alternativa final `.` garante.
- **M28 = M05 + M06.** Mostra que a conferência é a única defesa contra um lexer com perda: com o M28, 35 dos 106
  casos ficam com `integridade_lexica = false` e decisão `SEGUIR_E2` (erro silencioso tratado como seguro). Com a
  conferência (M06 sozinho), todos esses casos viram `OMITIR` pelo G2.

## 9. Hashes

`SHA256SUMS` nesta pasta cobre todos os arquivos da entrega (`sha256sum -c SHA256SUMS`). Principais:

| Arquivo | SHA-256 |
|---|---|
| `sombra-e1.sql` | `6771ac7d0195f650f053dfcace22e48c359e4117b4d92d0a067bd1476a50cb7f` |
| `sombra-e1.base.sql` | `3ffb2365f4aae12a3afbf095be5849be4044148bad3d9e4dff382c89520d7250` |
| `casos-e1.jsonl` | `ebd48367f7a8392bbd275fb64b54c9753fe5194c436edc453ffe0aed7e28fb2c` |
| `casos-e1-compl.jsonl` | `e40b9458739dd9bc84ba859d1df83e3534ad24e42c154385ea7e266bdecee84b` |
| `casos-e1-aud1.jsonl` | `5627645b0aee599b823695ccba3d71aa447478efeffd2063487369cb1db13899` |
| `resultado-casos-e1-on.csv` | `dd4bfe8ef5d4e596c24808b37d9fa6e479729045a9253bb6cc8c4aec1b767721` |
| `regressao-e1-on.csv` | `b6224b252a6b0902e967a725a0f588b904df731ee3f46ff7984e7f5ca29b6b65` |
| `resumo-delim-e1.json` | `ec2140135a20b829b7aeaab447914d9b0cc80cd59a25099fc23ce488281e8e8f` |
| `resultado-mutantes-e1.json` | `aac8f721a87a5851cd551a6ece96c7c199c5ef4f56e829f8621f8f9689520df9` |
| `entradas-congeladas.sha256` | `d865c788729daceda838813c51554342e4957572b8c63e861e7cd23ee9f8538f` |

## 10. R9 intacta e nenhum fluxo operacional conectado

- Os quatro blocos foram só lidos: `bloco{1..4}.sql` são conferidos por SHA-256 em `entradas-congeladas.sha256`, e o
  diff da branch toca só `auditoria/h3b-r10-e1/`.
- Saída da R9 com a sombra presente: em `tpol`, nos 4 blocos × on/off, a saída da R9 é byte a byte igual à publicada
  na R9A (`bloco{n}-tpol-{m}.csv`). Ela também é igual quando a sombra roda na mesma transação, antes dela
  (`psql -1`).
- Nenhum bloco, migration, função ou objeto de banco foi criado ou alterado. Todas as execuções foram locais,
  read-only. Nada rodou no Lovable, no Supabase ou em produção.
- Os artefatos congelados de R9 (`ba9ee85`), R9A (`970c1ed`) e R10 v1–v5 não mudaram: `git diff` vazio entre esses
  commits e `2e59ed3` nas pastas correspondentes, e a v5 não recebeu commit.

## 11. Limitações, riscos e critérios não comprovados

1. **C13 só no volume local.** Os blocos 3 e 4 tinham 0 campos SQL no tpol. O tempo com o volume de produção não
   foi medido, porque a autorização proíbe rodar lá.
2. **G6 usa uma lista fixa de fragmentos.** Ela é conservadora: não classifica nomes, porque isso é da E2+. Não cobre
   `concat()`, `format()` nem `||` dentro de literais dólar de funções (o corpo é um token só). No material histórico
   dá 0 falso positivo, 4 falsos negativos com o sinal no identificador ou no segmento vizinho (C03, C06, C11, C24) e
   um conflito: os 5 acionamentos são casos que o oráculo aceita só como `MASCARADO` (`REVISAO-AUDITORIA-1.md` §6).
3. **G7 delimitadores.** Desde a revisão de auditoria 1, o G7 aciona ⟺ a sequência de `( [ ) ]` não é bem formada
   (desbalanceada, cruzada ou com tipo trocado), o que foi provado exaustivamente até 7 delimitadores. Omitir um
   fragmento desbalanceado (L2b da R9A) continua sendo interpretação minha da seção 5.2. O diagnóstico com só o
   final ≠ 0 traz `posicao` nula.
4. **G5 é conservador.** Ele omite literais aceitos pelo PostgreSQL: bytes crus válidos em sequência UTF-8
   (`\xC3\xA9`), `\xg`, par substituto `\uDBFF\uDC00` e todo `U&` com escape (12 de 107 na tabela; análise individual em `REVISAO-AUDITORIA-1.md` §5: todos sintéticos, 0 em dados reais).
5. **G8 roda sobre a saída da R9 como candidata.** A máscara da R10 só chega na E3, então o G8 nunca acionou em
   dados reais. Com candidata nula, o G8 não é avaliado, e isso ficou nos casos congelados. Na E3 a candidata
   ausente deve falhar fechada (requisitos em `REVISAO-AUDITORIA-1.md` §7).
6. **Textos acima de 256 KB não são lexados.** O G7 omite, e a integridade fica nula.
7. **As tags `$tag$` viram alternativas do padrão.** Uma tag aparente dentro de um literal adiciona uma alternativa
   a mais, sem efeito na cobertura (mostrado pelo fuzz). O custo cresce com o número de tags distintas.
8. **`SEGUIR_E2` não é "seguro".** Significa só que nenhum portão léxico acionou. A segurança da saída continua sendo
   só da R9.
9. **Itens não comprovados:** o desempenho em produção, a confirmação do auditor sobre o item 3, a decisão sobre o
   conflito G6 × oráculo (5 casos) e a adequação da lista `sb_frag`.

## 12. Parecer do Claude

**E1 revisada (revisão de auditoria 1) e entregue de novo para auditoria independente. Segue pendente de aprovação;
não é uma aprovação.**

Justificativa, critério a critério:

- **Reconstrução 100% exata:** evidência nas seções 4 e 5 (6.032 textos lexados, nenhuma perda), reproduzível.
- **C13:** razão máxima 1,329 e total máximo 3,49 s (09/12, sombra corrigida), no volume local. Não comprovado no volume de produção, que não
  posso medir sem rodar lá.
- **Sem divergência ON/OFF fora do G1:** fuzz com `g1_incoerente = []` e saídas iguais nas duas sessões.
- **Nenhum erro silencioso tratado como seguro:**
  - token de erro, reconstrução divergente, texto nulo, texto grande demais e modo residual inválido acionam portão;
  - o M28 mostra o que aconteceria sem a conferência.
  - Exceção registrada: candidata nula não é avaliada pelo G8 (item 5 da seção 11).
- **Reprodutível localmente:** `verifica-reproducao-e1.sh` (resultado na seção 13).

Pontos que dependem do auditor antes da E2:

- a correção do G7 (delimitadores cruzados) e a omissão de fragmentos desbalanceados;
- a ordem sugerida para liberar os 12 literais do G5, que só pode acontecer com decodificador (E2+);
- o conflito G6 × oráculo nos 5 casos `MASCARADO` e a revisão da lista `sb_frag` (`REVISAO-AUDITORIA-1.md` §6);
- os requisitos de falha fechada do G8 para a E3.

A E2 não foi iniciada.


## 13. Execução do script de reprodução

**Revisão de auditoria 1.** Executado do zero sobre o commit `42317a9`, em 09/12/2026, com
`PSQL="runuser -u postgres -- psql" bash verifica-reproducao-e1.sh /tmp/audwt10v5/auditoria`. Resultado:
**25/25 verificações**. O log completo está em `reproducao-e1.log`. A entrega de 08/12 (`3753da1`) tinha 19/19; as
6 verificações novas cobrem os casos de auditoria 1, o G7 exaustivo e as análises do G5/G6.

O script regenera casos, sombra e todas as saídas, que saem byte a byte iguais às commitadas, e roda de novo os 31
mutantes. Os dois resumos com tempo (`resumo-blocos-e1.json`, `resumo-regressao-e1.json`) foram mantidos na medição
commitada. Nesta reprodução, a razão máxima de C13 foi 1,329 e o total máximo foi 3,62 s.
