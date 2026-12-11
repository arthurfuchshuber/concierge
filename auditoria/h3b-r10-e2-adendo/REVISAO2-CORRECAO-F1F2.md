# H3-b / R10 / E2, adendo ALIN: correção F-1/F-2 e revisão da linha de base (só desenho)

Base: 4c24a72 (revisão consolidada), preservada sem alteração. Branch LOCAL `auditoria/h3b-r10-e2-adendo-alin`.
Nada foi implementado. R9, R9A, E1, E2, oráculo v4 e blocos não mudaram. **A E2 continua REPROVADA**, e nenhuma
implementação está autorizada.

## 0. Limites (ler primeiro)

- Quem escreveu este desenho, os casos, os modelos de referência e as medições é o mesmo assistente. Isto **não** é
  revisão independente.
- `pc1r2_ref.py` é um modelo de desenho em Python. Não é a R9 corrigida.
- `emula_pc1r2.py` emula o ponto de integração assim: roda o motor EXATO da R9 (SHA 43502ea5) e troca, só na consulta
  montada em memória, o modo do campo pelo modo que a própria R9 deu ao original. Emulação não prova o comportamento
  de um código que ainda não existe.
- Ambiente: PostgreSQL 16.15 local. **O 17.6 de produção não foi testado**, e não houve nenhuma consulta a produção.

## 1. Rastreabilidade

| commit | conteúdo |
|---|---|
| 4c24a72 | base (consolidada), preservada |
| 2917232 | **congelamento** de `casos-correcao-f1f2.tsv` (59 casos), antes de qualquer modelo, sonda ou medição |
| d5a23e9 | congelamento complementar AP2 (7 casos), antes de rodar (motivo: §6.5) |
| (conteúdo, fase 1, fase 2) | ver os logs `reproducao-correcao-f1f2-fase*.log` e a mensagem de entrega |

Os 59 casos se dividem em:
- **F1** (18): comentário com delimitador dollar-quote. Inclui as 3 saídas reais de `pg_get_functiondef` do PG 16.15,
  obtidas numa transação desfeita (F1-01, F1-02, F1-03).
- **F2** (22): vírgula, `||`, literal na linha seguinte, CRLF, CR isolado, comentário de linha e de bloco, com e sem
  contexto sensível.
- **NC** (8): controles negativos INALTERADO, que substituem N06, S36, X12 e X14 como controles.
- **PA** (6): `with_check` e `indexdef`.
- **AP** (5): ALIN com marcador de comentário.

## 2. PC-1r revisada (correção F-1) — especificada

Primeira regra que casar decide. As regras R1 a R7 vêm de 4c24a72; as novas estão marcadas.

| regra | condição | resultado |
|---|---|---|
| R1 | campo não SQL | FORA_PC1 |
| R2 | sem `--` e sem `/*` | INALTERADO_PC1 |
| R3 | erro léxico da E1 em on ou off, ou tokens on ≠ off | OMITIDO_PC1 |
| R4 | comentário de bloco com `/*` interno (aninhado) | OMITIDO_PC1 |
| **R4b** (F-1) | algum comentário contém a forma `\$[A-Za-z0-9_\x80-]*\$`: inclui `$function$`, `$$`, `$x$` e também `$1$`, de propósito (falha fechada) | OMITIDO_PC1 |
| R5 (mantida) | `definicao` sem `$function$` delimitador e literal dólar contendo `--` ou `/*` (caso `$functionx$`) | OMITIDO_PC1 |
| **R4c** | a varredura independente (§3) dá erro, ou acha comentários em posições diferentes das da E1, em on ou off | OMITIDO_PC1 |
| R7 | nenhum comentário | INALTERADO_PC1 |
| R6 | troca cada comentário por `-- comentário omitido` ou `/* comentário omitido */` | MASCARADO_PC1 |
| **R6v** | a saída de R6 falha em VE-1 ou VE-2 (§3) | OMITIDO_PC1 (portão final) |

Detalhes:
- Marcador de omissão do campo: `[omitido: comentário sem delimitação segura]` (sem mudança).
- A E1 não muda. O caso F-1 (`AS $function$select 1 -- fim$function$`) cai em R4b. Se R4b faltasse, cairia em R4c.
  Se faltassem as duas, cairia em R6v (§3.3).
- `comentarios_mascarados` (P-PC1-2, §7.1): número de comentários trocados em R6; 0 em R2/R7; nulo em OMITIDO_PC1.

## 3. Verificações estruturais independentes da E1 — especificadas e exercitadas no modelo

### 3.1 As duas verificações

- **VE-1 (contagem bruta, sem lexer).** A sequência de ocorrências da forma `\$[A-Za-z0-9_\x80-]*\$` na saída tem de
  ser idêntica à da entrada. A expressão é a mesma da R4b.
- **VE-2 (varredura independente, `scan_pg`).** Foi escrita a partir das regras do `scan.l` do PostgreSQL, sem usar a
  E1. Cobre:
  - `--` até CR ou LF;
  - `/* */` aninhado com contagem;
  - `'…'` com `''`, e barra invertida em `E''` ou na leitura off;
  - `U&`, `"…"` e `$tag$…$tag$`.

  Em `definicao`, um literal dólar precedido de `AS` é tratado como corpo de função e varrido como código, como o
  PL/pgSQL e o SQL fazem. A saída é rejeitada se:
  - (a) a sequência de tokens que não são comentário diferir da entrada;
  - (b) algum comentário da saída não for exatamente um marcador;
  - (c) aberturas e fechamentos de corpo não se parearem;
  - (e) houver literal, identificador, comentário ou literal dólar aberto.

### 3.2 Argumento de que nenhum delimitador se perde

Uma ocorrência da forma `$…$` só tem `$`, letras, dígitos, `_` e caracteres não ASCII. Por isso nunca atravessa o
início de um comentário (`--` ou `/*`) nem o seu fim (CR, LF, fim do texto ou `*/`).

Com R4b, nenhum comentário trocado contém essa forma, e os marcadores não têm `$`. Logo, a sequência fora dos
comentários é toda a sequência, e ela fica idêntica. Essa é a VE-1. O R6v torna isso um portão: se o argumento
falhasse, o campo seria omitido.

### 3.3 Demonstração executada (modelo de desenho)

`fuzz-estrutura-pc1r2.py 4` roda 168.312 textos por variante. São três conjuntos:
- enumeração exaustiva de todos os textos de até 4 caracteres sobre `$ f 1 - / * ' LF CR espaço a`, sozinhos (em
  `definicao` e em `qual`);
- os mesmos textos dentro de um corpo `AS $function$…$function$`;
- 60 mil combinações aleatórias de peças estruturais, sozinhas e dentro do corpo, com semente fixa.

| variante | resultado observado |
|---|---|
| modelo | 0 violações fora do portão; R6v acionado 0 vezes; R4b 11.449; R4c 1.931 |
| sem R4b | 0 violações; o R6v pega 4.691 |
| sem R4b e R4c | 0 violações; o R6v pega 12.496 |
| sem R4b, R4c e R6v (= F-1) | 11.419 saídas com delimitador perdido (VE-1), 7.716 com varredura aberta, 89 com tokens trocados |

Nos casos congelados, a PC-1r de 4c24a72 perde delimitador em 10 casos: F1-01, 02, 04, 05, 06, 07, 12, 13, 15 e
PA-W2. A revisada não perde em nenhum.

## 4. Correção F-2 (propagação pela cadeia) — executada na R9 real e na emulação

### 4.1 O que foi rodado

`mede-f2-r9.py` roda 43 casos congelados (F2, NC, PA e os F1 não omitidos), cada um nas sessões on e off, em cinco
execuções:

| execução | motor | entrada |
|---|---|---|
| A | R9 real | original |
| B | R9 real sem mudança | saída da PC-1r |
| C | emulação | marcador novo sem colchetes |
| D | emulação | marcador de 4c24a72, com colchetes |
| E | emulação, referência "a cadeia ignora comentários" | texto sem comentários |

Critérios:

| critério | definição | exigência |
|---|---|---|
| EXTRA | literal mascarado em C e não na referência E | 0 |
| FALTA | o contrário de EXTRA | medido |
| PERDA | literal mascarado pela R9 atual sobre o original (A) e não com a PC-1r | medido |
| passos só com marcador | passos que disparam em C e não em E | medido |

### 4.2 Resultado observado

| medida | on | off |
|---|---|---|
| EXTRA com o marcador novo (casos com EXTRA > 0) | 0 de 43 | 0 de 43 |
| EXTRA com o marcador de 4c24a72 (F-2 reproduzido) | 12 de 43 | 12 de 43 |
| passos que disparam só com o marcador novo | nenhum | nenhum |
| PERDA (classificação perdida em relação à R9 atual) | 0 | 0 |
| esperado congelado, marcador novo | 41 de 43 | 41 de 43 |
| esperado congelado, PC1-I2 (§4.3) | 43 de 43 | 43 de 43 |
| R9 real sem mudança sobre a saída da PC-1r: modo diferente do original | 1 (F2-20) | 1 (F2-20) |

Os 12 casos com EXTRA no marcador antigo são F2-01, 02, 03, 04, 05, 08, 09, 10, 11, 12, 14 e 22. Isso cobre
vírgula, `||`, literal na linha seguinte, CRLF e CR isolado.

**Conclusão observada.** Tirar os colchetes elimina o mascaramento adicional em todos os casos. Mas **não** torna a
cadeia cega aos comentários. Em F2-17 e F2-18, o marcador funciona como barreira: o `'sufixo'` e o `'publico'`
deixam de ser mascarados, e a referência sem comentários os mascararia por propagação. Esse é o mesmo comportamento
que a R9 atual tem com o comentário original (PERDA = 0). Ou seja: é falta de máscara relativa a um literal não
sensível, não é excesso. Mesmo assim, reprova o esperado relacional congelado (`REL`).

F2-20 mostra que a R9 sem mudança, rodando sobre o texto da PC-1r, decide outro modo. O roteador tem de rodar sobre o
original.

### 4.3 PC1-I2: a cadeia ignora os spans de comentário — especificada e emulada

1. O passo 0 da cadeia recebe o texto **sem comentários**: comentário de linha vira ''. Comentário de bloco vira ' '
   só quando não há espaço antes; essa regra de espaçamento foi ajustada depois da 1ª rodada e muda só espaços.
2. Resíduos e vestígios rodam sobre a saída da cadeia, que não tem comentários.
3. **Reinserção.** Os marcadores voltam pelo alinhamento de unidades: tokens que não são espaço, e `[omitido…]` conta
   como uma unidade. A reinserção exige:
   - as unidades que não são literal precisam ser idênticas;
   - cada marcador volta ao mesmo intervalo entre unidades, depois do mesmo número de quebras de linha e com o mesmo
     recuo;
   - um marcador de linha exige quebra de linha antes da unidade seguinte.
4. Se o alinhamento falhar, se faltar a quebra de linha ou se VE-1 ou VE-2 falharem sobre o resultado, o campo é
   omitido.

Resultados emulados:
- casos congelados: 43 de 43 nas duas sessões;
- oráculo: nos 13 registros mascarados × 2 sessões, as saídas de I2 e do marcador novo são idênticas, salvo espaços
  (26 de 26);
- blocos: idênticas nos 3 objetos do bloco 2;
- varredura do §3.3 com cadeia identidade: 5.946 reinserções aprovadas, 0 violações e 75 omissões por falha fechada,
  todas em textos patológicos (por exemplo, CR + comentário + LF, que vira CRLF ao tirar o comentário).

**Recomendação (decisão do titular, D-PC1-F2):** PC1-I2 com o texto de marcador sem colchetes. É a única forma que
atende ao critério relacional congelado, e o conteúdo do comentário deixa de influir na cadeia. A alternativa mais
simples, só trocar o marcador, dá o mesmo resultado em todo o material real medido. Ela difere só na propagação
através do comentário, no sentido de menos máscara.

## 5. Integração revisada na R9 — especificada

```
folhas → textos → classificados → classificados_m       (roteador INALTERADO, sobre o ORIGINAL)
       → comentarios_pc1 [NOVA]  pc1_estado, pc1_regra, pc1_semcom (texto sem comentários), pc1_coms (posições)
       → passos / cadeia [base n=0 MUDA]  txt0 = pc1_semcom se MASCARADO_PC1, senão o original
       → mascarados → residuos / verificacao           (inalteradas; rodam sem comentários)
       → reinsercao_pc1 [NOVA]   reinsere marcadores + VE-1/VE-2; falha → OMITIDO_I2
       → seguros [1 ramo NOVO]   OMITIDO_PC1 ou OMITIDO_I2 → '[omitido: comentário sem delimitação segura]'
       → alteradas / reconstrucao / protegido / contagem (contagem muda: N do 'mascarado em N trecho(s)')
```

- **Lexer.** O lexer da E1 entra no motor nas duas leituras, e `scan_pg` entra como verificação independente. As duas
  coisas são código novo na R9 e exigem autorização própria.
- **Situação.** Os marcadores sem colchetes não são contados pelo `regexp_count('[[]omitido')`. Por isso, N passa a
  ser essa contagem mais `comentarios_mascarados`; sem isso, sairia "mascarado em 0 trecho(s)". Omitido continua
  `omitido inteiro`. Na E4, `integridade = false` em toda saída alterada (C-F6).
- **Contrato final da E4.** O marcador de omissão novo entra na lista fechada do C-F4. O marcador de comentário fica no
  meio do texto e não começa com `[omitido`.
- **Efeitos.** A mudança da R9 invalida o SHA 43502ea5 usado pela E1 e pela E4 (D-E4-5) e exige nova linha de base
  (§8).

## 6. Casos, controles e matriz — executados no modelo e na emulação

1. **Modelo × casos congelados** (`verifica-correcao-f1f2.py`): 60 conferem e 1 diverge, de 61 avaliáveis. Os
   61 são os 54 casos F1, F2, NC e PA mais os 7 AP2. Os 5 AP não se avaliam (§6.5).
   - A divergência é **F1-17** (`'-- $function$'` dentro de literal num corpo `$function$`). O esperado congelado era
     INALTERADO R7; o modelo omite por R4c.
   - Motivo: pelo PostgreSQL, o corpo termina no `$function$` de dentro do literal, e a leitura da E1 é outra. O
     esperado congelado estava errado no sentido inseguro. O arquivo congelado não foi editado. O roteador atual já
     rebaixa esse texto (3 `$function$`).
   - Os 30 PA de 46115ce mantêm a mesma decisão (estado e regra) em 30 de 30, com o marcador novo.
2. **Controles negativos NC-01..08** (substituem N06, S36, X12 e X14 como controles; o oráculo não muda): os 8 saem
   da R9 idênticos à entrada, em on e off.
3. **Supersedes remedidos no C2 v5** (emulação, não estimativa):
   - os registros que passam a reprovar são **exatamente os mesmos 7** S-PC1-1..7, com o marcador novo e com I2, on e
     off;
   - com a sobreposição proposta, os 7 aprovam;
   - os outros 12 registros com comentário continuam aprovando.
4. **deve_sumir.** Nenhum supersede muda `deve_sumir`. Conferido um a um, nas duas variantes e nas duas sessões
   (`resultado-pc1r2-deve-sumir.tsv`): nenhum segredo na saída, 28 de 28 linhas.
5. **AP.** Os AP-01..05 não têm literal contado, então a ALIN não os avalia (SEM_ANOTACAO). É defeito de
   especificação dos casos, registrado. Os AP2 com literal contado conferem 7 de 7 com a regra proposta R-ALIN-19.
   Sem ela, `alin_ref2.py` dá `comentario_divergente` nos 7. Nunca sai R9_COBRE.
6. **13 registros mascarados e 3 objetos do bloco 2.** As saídas emuladas estão em `resultado-pc1r2-oraculo.tsv` e
   `resultado-pc1r2-blocos.tsv`.
   - Nos 3 objetos (ids 4, 5 e 7), a saída é a da R9 atual com os comentários trocados (1, 3 e 6 comentários), e os
     delimitadores são preservados.
   - No oráculo: 13 MASCARADO (R6), 3 INALTERADO (R7) e 3 OMITIDO (R3 R26, R4 R10B02, R5 R03), sem R4b, R4c nem R6v
     nos dados reais.
7. **Matriz.** Continua **PROPOSTA**: os 7 supersedes não estão aprovados, o oráculo não foi editado e a matriz não
   está declarada aprovada.

## 7. Propostas

1. **P-PC1-2 = SIM** (proposta). Cria a chave `comentarios_mascarados` no objeto de `textos_nao_exibidos_integralmente`,
   só para campo SQL. O valor é o número de tokens de comentário da E1 (leitura on, igual à off por R3) trocados por
   marcador. É 0 quando o campo aparece na lista sem comentário trocado, e nulo em campo omitido (OMITIDO_PC1 ou
   OMITIDO_I2), onde os comentários não são contados.
2. **P-ALIN-PC1** segue aberta até o titular fixar o marcador final. Proposta R-ALIN-19: quando o comentário da
   candidata é exatamente o marcador do mesmo tipo (linha ou bloco), na posição de um comentário do original, o par
   vale `comentario_nao_verificavel` e nunca R9_COBRE. Qualquer outro texto continua `comentario_divergente`. Casos
   AP2 congelados em d5a23e9.
3. **`$functionx$`.** A omissão por PC1-R5 fica, e a E1 não muda.
4. **Os 7 supersedes** seguem como proposta. Foram remedidos (§6.3); falta a decisão do titular.

## 8. Plano de linha de base — completo; parte executada

O que foi **executado** agora, com `linha-de-base-r9.sh` e a R9 ATUAL (sem PC-1r), on e off. Evidência em
`resultado-linha-de-base-r9.tsv`:
- **suíte R9:** 747 casos, CSV byte a byte igual à referência, `aprovado` 747 de 747;
- **corpus:** 440 itens, byte a byte igual;
- **R9A:** 529 expressões (307 políticas) e 217 funções, byte a byte iguais;
- **fixture com 55 segredos:** nenhum segredo nas saídas dos 4 blocos.
  - Os blocos 1 e 2 são byte a byte iguais.
  - O bloco 3 difere só na Q15 (datas do dia).
  - O bloco 4 difere só na Q13c (janela "últimas 24 horas"): hoje ela devolve 0 linhas, e em 08/12 devolvia 5.
    **Essa parte da fixture deixou de ser exercitada.** Para medir a correção, a fixture precisa ser semeada com datas
    relativas ao dia da execução.

O que **não** foi executado, só planejado: `runall-r9a.sh` (reaplica migrations), `mktest9.py`, `mkinspecao9.py`,
`build9.py`, `assemble9.py`, `verifica9.py`, `mktest-r9a.py`, `mede-pares-alin.py` e `ce13-parcela-alin.py`.

Os desenhos R10 v1 a v3 são **só histórico**. O v4 entra só pelo oráculo, que não muda. O v5 entra pelo contrato C2,
o avaliador.

Tabela gerada por `gera-plano-linha-de-base.py` (cópia em `plano-linha-de-base.md`):

<!-- PLANO -->
| grupo | artefato | sha256 (16) | papel | dependências | reprodução | critério | executado nesta etapa |
|---|---|---|---|---|---|---|---|
| Suíte R9 | `h3b-coleta/teste-mascara.sql` | 03bd5c2128741cb6 | 747 casos (casos-teste*.tsv + casos-novos*.tsv), gerado por mktest9.py | t3 (UTF8), motor 43502ea5 | linha-de-base-r9.sh (psql -f, on e off) | CSV byte a byte = resultado-execucao-{on,off}.csv; aprovado=True 747/747 | SIM, evidência resultado-linha-de-base-r9.tsv |
| Suíte R9 | `h3b-coleta/mktest9.py` | 2b963955af1a584c | gerador da suíte | casos-teste*.tsv, bloco4.sql | python3 mktest9.py (só regenerar e comparar o SQL) | SQL gerado = teste-mascara.sql | não |
| Suíte R9 | `h3b-coleta/resultado-execucao-on.csv` | 36644a1843384321 | referência on | - | - | referência | não |
| Suíte R9 | `h3b-coleta/resultado-execucao-off.csv` | 36644a1843384321 | referência off | - | - | referência | não |
| Corpus 440 | `h3b-coleta/inspecao-repositorio.sql` | af2146ed91e2fc5b | 133 funções + 307 políticas do repositório (440 itens) | t3, corpus-repositorio.tsv, mkinspecao9.py | linha-de-base-r9.sh | CSV byte a byte = inspecao-repositorio-saida-{on,off}.csv (438/440 intactos) | SIM, evidência resultado-linha-de-base-r9.tsv |
| Corpus 440 | `h3b-coleta/corpus-repositorio.tsv` | 63914ccb9c4453a8 | entrada do corpus | - | - | hash | não |
| Corpus 440 | `h3b-coleta/mkinspecao9.py` | cebab185bf056d47 | gerador da inspeção | corpus-repositorio.tsv | python3 mkinspecao9.py | SQL gerado = inspecao-repositorio.sql | não |
| Fixture 55 | `h3b-coleta/fixture-local*.sql (4)` | 3d9bd6abbb2f0995 | fixture local t9 (fixture-local, -r7, -r8, -r9) | PostgreSQL 16 local, banco t9 descartável | já aplicada no t9 local; reaplicar só em banco novo | hash dos 4 arquivos | não |
| Fixture 55 | `h3b-coleta/segredos-semeados*.txt (4)` | 6c4b17510745a2cb | 55 segredos semeados (27+5+17+6) | - | - | nenhum segredo em nenhuma saída dos 4 blocos | SIM, evidência resultado-linha-de-base-r9.tsv |
| Fixture 55 | `h3b-coleta/bloco1..4.sql` | 7a62cc5b1745bd17 | os 4 blocos (motor idêntico 43502ea5) | t9 | linha-de-base-r9.sh | blocos 1 e 2 byte a byte; 3 e 4 só diferenças dependentes do relógio | SIM, evidência resultado-linha-de-base-r9.tsv |
| Fixture 55 | `h3b-coleta/verifica9.py` | 3cfcea8f63e9462e | verificação dos blocos (somente leitura, sqlparse) | saida-bloco*.csv, sqlparse 0.6.1 | python3 verifica9.py | verificacao-blocos.md igual | não |
| Ferramentas | `h3b-coleta/build9.py` | 22bdc05a95b70940 | monta os passos da r9 | engine.sql | python3 build9.py | motor gerado com SHA 43502ea5 | não |
| Ferramentas | `h3b-coleta/assemble9.py` | a5d951aadd8be0b7 | monta os 4 blocos | common_hdr.txt, engine.sql | python3 assemble9.py | bloco1..4.sql iguais aos versionados | não |
| Ferramentas | `h3b-coleta/engine.sql` | 43502ea50762efe7 | motor fonte | - | - | hash | não |
| R9A | `h3b-coleta-r9a/runall-r9a.sh` | fcd879dcea488add | reprodução completa da R9A (migrations do repositório) | ../src = 4e55162, tpol | runall-r9a.sh (NÃO executado: reaplica migrations) | tabelas resultado-*.md iguais | não |
| R9A | `h3b-coleta-r9a/mkarmazenadas.py` | 2764a373a9cf157a | 529 expressões (307 políticas, 381 instâncias + conjunto B) | politicas-armazenadas.tsv, final-pg_policies.csv, motores/bloco4-r9.sql (ba9ee85) | linha-de-base-r9.sh | armazenadas-r9-{on,off}.csv byte a byte | SIM, evidência resultado-linha-de-base-r9.tsv |
| R9A | `h3b-coleta-r9a/mkfuncoes.py` | 519c9de7267f8862 | 217 funções armazenadas (pg_get_functiondef) | final-funcoes.csv, motores/bloco4-r9.sql | linha-de-base-r9.sh | funcoes-r9-{on,off}.csv byte a byte | SIM, evidência resultado-linha-de-base-r9.tsv |
| R9A | `h3b-coleta-r9a/mktest-r9a.py` | f1bf81e65dbdcb54 | casos adversariais da R9A | casos-adversariais-r9a.tsv | python3 mktest-r9a.py r9 + psql | adversariais-r9-{on,off}.csv | não |
| E1 | `h3b-r10-e1/entradas-congeladas.sha256` | d865c788729daced | 23 entradas congeladas da E1 (blocos, oráculo v4...) | AUD de 2e59ed3 | sha256sum -c (dentro de AUD) | todas OK | não |
| ALIN | `h3b-r10-e2-adendo/mede-pares-alin.py` | 1d9ee95615730629 | pares texto × candidata com ALIN (298+7+106+1.949+blocos) | E2 9124ecb, modelo_alin.py, t3, tpol | python3 -I -B mede-pares-alin.py | resultado-pares-alin.tsv igual | não |
| ALIN | `h3b-r10-e2-adendo/ce13-parcela-alin.py` | d906a4eb19ad36e4 | tempo da parcela ALIN no bloco 2 (CE13) | tpol, jit off, 7 execuções | python3 -I -B ce13-parcela-alin.py | informativo (tempo); meta CE13 ≤ 2 | não |
| Histórico | `h3b-r10-desenho/ (v1)` | 40b74ac5a7e3b9e3 | R10 v1: só histórico | - | - | não é linha de base | não |
| Histórico | `h3b-r10-desenho-v2/` | 91bea9e9ae24c698 | R10 v2: só histórico | - | - | não é linha de base | não |
| Histórico | `h3b-r10-desenho-v3/` | 335ae4a2ad332bd2 | R10 v3: só histórico | - | - | não é linha de base | não |
| Oráculo | `h3b-r10-desenho-v4/oraculo-r10-v4.tsv` | a74585581f4a4915 | oráculo v4 (935 registros); NÃO muda | - | - | sha256 a7458558… | não |
| Oráculo | `h3b-r10-desenho-v5/oraculo_c2_v5.py` | 9beba5f257fab886 | contrato C2 v5 (avaliador); v5 = desenho aprovado na E0 | - | - | hash | não |
<!-- /PLANO -->

Critério de comparação depois da correção:
- suíte, corpus e R9A: só podem mudar os campos com comentário, e cada mudança tem de ser listada e justificada pelos
  TA-2 e TA-7;
- blocos: só os campos com comentário;
- nenhum dos 55 segredos aparece;
- `entradas-congeladas.sha256` da E1 continua conferindo; a nova versão do bloco4 vira entrada nova, sem reescrever a
  antiga.

## 9. Protocolo de aceitação TA — atualizado

| TA | o que | critério |
|---|---|---|
| TA-1 | PA01–PA30, F1, F2, NC e PA-W/PA-I congelados | estado, regra e texto exatos; F1-17 com esperado corrigido em novo congelamento, antes do código |
| TA-2 | estrutura **independente da E1** | VE-1 (sequência bruta de formas `$…$`) e VE-2 (`scan_pg`: corpo de função, aninhamento, pares de delimitadores) em todo campo MASCARADO (casos, oráculo, blocos, varredura do §3.3); 0 delimitador perdido ou desbalanceado |
| TA-3 | segredo | CM01–CM17, PA e F2 com segredo: ausente na saída FINAL |
| TA-4 | oráculo | C2 v5 nos 935 registros com S-PC1-1..7 sobrepostos: só os 7 mudam, e os 7 aprovam |
| TA-5 | blocos reais | só mudam os campos com comentário (hoje bloco 2, ids 4, 5 e 7) |
| TA-6 | tipos de campo | um caso aprovado por campo: definicao, qual, column_default e **with_check (PA-W1..3) e indexdef (PA-I1..3)** |
| TA-7 | **zero máscara adicional** | por campo MASCARADO e por sessão: EXTRA = 0 contra a referência sem comentários; nenhum passo dispara só por causa do marcador; PERDA = 0 contra a R9 atual; casos F2 congelados (vírgula, `\|\|`, literal na linha seguinte, CRLF, CR, linha e bloco) |
| TA-8 | **suíte R9 completa e fixture** | suíte de 747 casos, corpus de 440 itens, R9A (529 + 217) e os 4 blocos na fixture t9 (com datas relativas), em on e off; nenhum dos 55 segredos aparece; diferenças só em campos com comentário |
| TA-9 | roteador | modo e motivo iguais aos da R9 atual sobre o original (F2-20 é o caso que pega a integração errada) |
| TA-10 | situação, integridade e `comentarios_mascarados` | conforme o §5 e o §7.1 |
| TA-11 | mutantes, cada um com matador declarado antes | sem R4b (F1-01, pego por R4c ou R6v); sem R4c e R6v (F1-01, se R4b também falha); marcador com colchetes (F2-01..05, EXTRA); PC-1r antes do roteador (F2-20); reinserção sem exigir quebra de linha (fuzz §3.3); mais os de 4c24a72 |
| TA-12 | **desempenho** | por bloco real (tpol), mediana de 7 execuções, jit off: t(R9 corrigida) / t(R9 atual) ≤ **1,15**, acréscimo ≤ **2 s**, e o CE13 recalculado com a R9 corrigida continua ≤ 2 (meta da E2) |
| TA-13 | PostgreSQL 17.6 UTF8 | TA-1 a TA-12 repetidos. **Dependência de ambiente**: hoje indisponível; não simular |
| TA-14 | medição em produção | consulta só de leitura, **com autorização**: quantas definições têm `--` ou `/*` e quantas cairiam em R3, R4, R4b, R4c, R5 ou R6v. **Dependência de autorização**; não simular |

Justificativa do TA-12:
- A PC-1r só lê os campos que têm `--` ou `/*`. Hoje são 3 campos nos blocos reais e 19 no oráculo. Todos os outros
  saem pelo teste de presença, que é linear e barato.
- O ruído de máquina observado na E2 para o mesmo código foi de cerca de 10% (CE13 do bloco 2: 1,89 e 2,08).
- O limite de 1,15 cobre esse ruído e ainda acusa um custo real. O teto absoluto de 2 s impede que um bloco curto
  passe com folga relativa grande.
- O CE13 ≤ 2 continua sendo a meta já aprovada para a E2.

## 10. Separação pedida

| tipo | itens |
|---|---|
| correção especificada | R4b, R4c, R6v, VE-1, VE-2 (§2, §3); PC1-I2 e integração (§4.3, §5); P-PC1-2, R-ALIN-19 (§7); TA-1..14 (§9) |
| teste executado | `verifica-correcao-f1f2.py`, `fuzz-estrutura-pc1r2.py 4`, `mede-f2-r9.py` (R9 real e emulação, on/off), `mede-pc1r2.py` (oráculo C2 v5, blocos tpol, on/off), `linha-de-base-r9.sh` (R9 atual) |
| resultado observado | §3.3, §4.2, §4.3, §6 e §8, com os arquivos `resultado-*` |
| hipótese não provada | que uma R9 corrigida reproduza a emulação; comportamento em PG 17.6; volume e forma dos comentários em produção; custo (TA-12); H-E3-1..3; S4 |

## 11. Pendências e riscos residuais

- **Decisões do titular:**
  - D-PC1-F2: I2 (recomendada) ou só a troca do marcador;
  - texto final do marcador;
  - os 7 supersedes;
  - P-PC1-2;
  - P-ALIN-PC1 / R-ALIN-19;
  - novo congelamento de F1-17 com o esperado OMITIDO.
- **Dependências:**
  - PG 17.6 (TA-13), indisponível no ambiente;
  - medição em produção (TA-14), que precisa de autorização;
  - fixture com datas relativas para a Q13c e a Q15.
- **Riscos:**
  - a reinserção do I2 é a parte mais delicada de implementar em SQL; ela falha fechada (omite o campo), e o custo
    disso em produção é desconhecido;
  - R4c pode omitir funções válidas cuja leitura pela E1 difira da do PostgreSQL (0 casos nos dados reais medidos);
  - a R4b omite comentários com `$1$` e formas parecidas, de propósito;
  - a emulação troca só o modo; a R9 corrigida terá código novo (lexer e varredura) que precisa de teste próprio;
  - o `sombra_comum.roda` lê a saída do psql em modo texto, o que transforma CR e CRLF em LF. A emulação desta etapa
    contorna isso, mas medições anteriores com CR podem ter sido afetadas (nenhum registro do oráculo com
    comentário tem CR);
  - os achados e casos são do mesmo autor. Falta auditoria independente.
- **Fora deste escopo e sem mudança:** H-E3-1..3 e S1 × S4. A E2 segue REPROVADA.

## 12. Reprodução

```
git checkout auditoria/h3b-r10-e2-adendo-alin
cd auditoria/h3b-r10-e2-adendo
AUD=<auditoria/ de 2e59ed3> E4DIR=<auditoria/h3b-r10-e4-desenho de 042cb04> PSQL="runuser -u postgres -- psql" \
  bash verifica-correcao-f1f2-e2.sh          # modo estrito; MODO=gerar regrava os resultados
```

Os hashes de todos os arquivos estão em `SHA256SUMS`. A tabela abaixo é conferida por `confere-consistencia-f1f2.py`.

<!-- HASHES -->
| arquivo | sha256 |
|---|---|
| `casos-correcao-f1f2.tsv` | 20a320f44df5ea4118c0d63bd44e86c3aabd3a1cc200d324553fd7b712ccb67d |
| `casos-correcao-f1f2-ap2.tsv` | e6082527dbc76d65b6906cfff835ec6d809b65da60d84960f5e889cb9c9bcf64 |
| `CONGELAMENTO-F1F2.md` | 58cd76ce354f7f08b30b2c9698d73f72265af507a70116a2d713ddf957589a7c |
| `gera-casos-f1f2.py` | 3e2ed7b03d719d94a96d22cd59751717af1c543b494326a3e39d623ec0cd9d23 |
| `gera-casos-ap2.py` | ddec9d361195b404851c44ecb46bf005bf5b4b1633ead41ae9cc274fc98536b1 |
| `pc1r2_ref.py` | 8e71dc79c449342b7fc14394da0c3ee5de2ab612c64772b0e5df1267c54ed54b |
| `emula_pc1r2.py` | e69d5d8e98954814c0cd0ea40b3f0f228689478ef5611f1da8f126161b53aba6 |
| `verifica-correcao-f1f2.py` | a833132320cf166c05b88904b39f4a1e16ae913f4d9a03e4799016eaa7a802c0 |
| `fuzz-estrutura-pc1r2.py` | f19ddd0e23291b99486c097220f8822c89af6c679d7c72a6adaabedc796f602d |
| `mede-f2-r9.py` | 9a8544c068930f832a5c4ee6905683a1d3dabe81d94d62dbdaa04914dbc40160 |
| `mede-pc1r2.py` | 2523be1830bfb71472759cbf5e35b3b400d89f7b5673fa35c44e1e7b008b8bc9 |
| `linha-de-base-r9.sh` | 545f14a17a075ca3ba8f5c0c35505d69d92c79ba3875bb27db8afb854f6db5e2 |
| `gera-plano-linha-de-base.py` | 5b5155ccc6f3e3344138e70e9a0389c2c85cfee5a892ce6c045ef9e3442b97f7 |
| `supersede-pc1-proposto.tsv` | 1f9db0c212d103cc3790766283137b4afed3662ef9b81585e41477cf6c5b8d65 |
<!-- /HASHES -->
