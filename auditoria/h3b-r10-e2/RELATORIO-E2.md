# H3-b · R10 · E2: relatório de implementação e reprodução

**Estado: implementação entregue para auditoria independente. Não declarada aprovada.** A E3 não foi iniciada.

- **Desenho seguido:** `00b0d1b` (branch `auditoria/h3b-r10-e2-desenho`), escolhido pelo titular em 09/12/2026.
- **E1 aprovada:** `65cc421`. A pasta `auditoria/h3b-r10-e1/` não mudou (conferido por `SHA256SUMS` da E1).
- **Branch:** `h3b-r10-e2-implementacao`, **só local**. Sem push, PR, merge ou publicação.
- **Produção:** nada foi executado em produção; nenhuma migration; nenhum dado de produção lido. Tudo roda em
  Postgres 16.15 local, em transação só leitura (`default_transaction_read_only=on`).
- **Fora do escopo e não feito:** E3, E4, supersedes, alteração de oráculo, fixtures, matriz ou qualquer artefato
  congelado.

## 1. Commits (nesta ordem)

| Commit | Conteúdo |
|---|---|
| `145e5a2` | Congelamento antes do código: matriz de 298 (N46 → AMBIGUO), inventário (3 → AMBIGUO), léxico, referências SHA-256, textos, linha de base da E1, contrato do teste (`CONGELAMENTO-E2.md`) |
| `45e1107` | Código da E2, harnesses e 77 mutantes, registrados **antes** da 1ª execução completa |
| `bea29c7` | Correção pós-1ª execução (P28) e 1ª reescrita de desempenho; harnesses de E1 inalterada, blocos e fuzz |
| `555686a` | 2ª reescrita de desempenho (sem mudança de anotação); mutantes MA03/MQ04 ajustados ao texto novo |
| `3f8117f` | Harness do fuzz corrigido (referência do PG por token, isolada; valores em hexadecimal) |
| `d878d2c` | Alinhamento ao §2.7 passo 4, 7 casos complementares, relatório, tabela gerada, reprodução. A fase 1 da reprodução neste commit deu **19/20**: o detalhe do mutante MF07 trazia o caminho do arquivo temporário do psql, que muda a cada execução. Log preservado em `reproducao-e2-fase1-d878d2c.log` |
| `e7af14c` | Harness dos mutantes: caminho temporário trocado por `<tmp>/` no detalhe de erro (nenhum resultado muda). A fase 1 neste commit deu **19/20**: o CE13 falhou no bloco 2, sessão off (razão 2,08 com jit off; 2,00 com jit padrão), por variação de tempo da máquina; todo o resto passou. Log preservado em `reproducao-e2-fase1-e7af14c.log` |
| conteúdo final | 3ª reescrita de desempenho (classificação de nomes uma vez por nome distinto; saída de `sb2_anot` idêntica); CE13 com mediana de 5 execuções (antes 3); mutante MN17 ajustado ao texto novo |
| evidência fase 1 / fase 2 | Log da reprodução (`reproducao-e2.log`) e `SHA256SUMS` (ver §8) |

## 2. O que foi implementado

Tudo em SQL puro, dentro da própria consulta de cada bloco, como CTEs `sb2_*` acrescentadas à sombra da E1
(`sombra-e2.base.sql`, gerada como `sombra-e2.sql` por `gera-sombra-e2.py`). As CTEs da E1 não mudam: o gerador
copia a sombra da E1 aprovada e confere o SHA-256 dela.

A **saída única** da E2 é `sb2_anot(id, componente, alvo, posicao, valor, classe, evidencia)`. É só diagnóstico:
nenhuma CTE da E2 é lida por `sb_diag`, `sb_resultado` ou pela saída da R9.

| Componente | Desenho | O que anota |
|---|---|---|
| DEC | §2.2 | Forma e valor decodificado de cada literal/identificador de texto, por leitura (scs on/off), com as guardas do §2.2 (codificação lida em tempo de execução; fora de UTF8 só ≤ 0x7F; `chr`/`convert_from`/casts numéricos só dentro de `CASE` com guarda sobre dado) |
| NOME | §2.3, 5.3 do v3 | Classe do nome (FORTE, AMBIGUO, FRACO, NENHUM, INDETERMINADO), passo da precedência, componentes, esqueleto NFD só em UTF8 |
| PAPEL | §2.4, 5.4 do v3 | CHAVE, VALOR, CLASSIFICADOR, DESCONHECIDO ou INDETERMINADO pela lista exata do v3 |
| POS | §2.4 | Posição sintática de cada identificador/literal (tabela de posições do desenho) |
| DOBRA | §2.5, §2.5.1 | Dobra de constantes de `\|\|`, `concat`, `concat_ws`, `format`, `chr`, ou o motivo de não dobrar |
| DIN | §2.6 | Segmentos dinâmicos: ASSOC (EXATA por uma das 4 vias, senão INDETERMINADO com motivo), NOME (só com EXATA), FRAG |
| ALIN | §2.7 | Alinhamento do texto com a candidata da R9: R9_COBRE, R9_NAO_COBRE ou INDETERMINADO |

**Leituras.** A E1 lexa as duas leituras (scs on e off) em qualquer sessão. A E2 também: cada anotação traz a
leitura na evidência. O teste compara a anotação cuja leitura é igual à sessão.

## 3. Resultados

Os números abaixo são **gerados** por `gera-tabela-e2.py` a partir dos arquivos de resultado. A reprodução confere
que a tabela embutida é igual, byte a byte, à regenerada.

<!-- inicio: tabela-resultados-e2.md -->
<!-- gerado por gera-tabela-e2.py a partir dos arquivos de resultado; não editar à mão -->

**A. Teste de comportamento: 298 casos congelados (matriz-e2.tsv), por componente e sessão**

| Componente | Casos | Sessão on | Sessão off | Aprovados em todas as sessões |
|---|---|---|---|---|
| DEC | 30 | 28/28 | 2/2 | 30/30 |
| NOME | 71 | 71/71 | 71/71 | 71/71 |
| PAPEL | 52 | 52/52 | 52/52 | 52/52 |
| POS | 35 | 35/35 | 35/35 | 35/35 |
| DOBRA | 52 | 52/52 | 52/52 | 52/52 |
| DIN | 42 | 42/42 | 42/42 | 42/42 |
| ALIN | 16 | 16/16 | 16/16 | 16/16 |
| Total | 298 | 296/296 | 270/270 | 298/298 |

1ª execução completa (antes de qualquer correção): 564 de 566 linhas OK; falhas: P28/off, P28/on.

**B. Casos complementares (escritos depois dos mutantes; não cegos): 14 de 14 linhas OK** (7 casos × 2 sessões)

**C. Nomes (CE2/CE9)**

| Fonte | Nomes | OK | Esperado por classe |
|---|---|---|---|
| v3 | 111 | 111 | AMBIGUO 13, FORTE 45, FRACO 37, NENHUM 16 |
| inventario | 1.276 | 1.276 | AMBIGUO 22, FORTE 12, FRACO 18, NENHUM 1.224 |

**D. Codificação (X01–X10 × t3/tl1/tpol): 30 de 30 OK**

**E. CE1/CE11: fuzz (semente 20261209), referência = PostgreSQL do mesmo banco e sessão, por token**

| Banco | Sessão | Entradas | Erro do PG na sombra | Token aceito pelo PG | DECODIFICAVEL = PG | Conservador (motivo) | NAO_TEXTO | Divergências | > 0x7F por escape fora de UTF8 | Esqueleto fora de UTF8 |
|---|---|---|---|---|---|---|---|---|---|---|
| t3 (UTF8) | on | 10.000 | 0 | 7.541 | 5.832 | uescape 460 | 1.371 | 0 | 0 | 0 |
| t3 (UTF8) | off | 10.000 | 0 | 5.618 | 4.190 | uescape 179 | 1.371 | 0 | 0 | 0 |
| tl1 (LATIN1) | on | 10.000 | 0 | 7.282 | 5.180 | codificacao_nao_utf8 440, uescape 457 | 1.325 | 0 | 0 | 0 |
| tl1 (LATIN1) | off | 10.000 | 0 | 5.682 | 3.707 | codificacao_nao_utf8 601, uescape 169 | 1.325 | 0 | 0 | 0 |
| tpol (SQL_ASCII) | on | 10.000 | 0 | 7.132 | 5.180 | codificacao_nao_utf8 290, uescape 457 | 1.325 | 0 | 0 | 0 |
| tpol (SQL_ASCII) | off | 10.000 | 0 | 5.554 | 3.707 | codificacao_nao_utf8 473, uescape 169 | 1.325 | 0 | 0 | 0 |

Resultado do fuzz: aprovado.

**F. CE8/CE10: saída da E1 com as CTEs da E2 na mesma consulta**

| Conjunto | Sessão | Linhas | Igual à E1 aprovada | Anotações da E2 |
|---|---|---|---|---|
| casos106_e1 | off | 106 | sim | 401.945 |
| casos106_e1 | on | 106 | sim | 401.945 |
| casos298 | off | 298 | sim | 7.586 |
| casos298 | on | 298 | sim | 7.586 |
| fuzz_t3 | off | 10.000 | sim | 137.026 |
| fuzz_t3 | on | 10.000 | sim | 137.026 |
| fuzz_tl1 | off | 10.000 | sim | 137.415 |
| fuzz_tl1 | on | 10.000 | sim | 137.415 |
| fuzz_tpol | off | 10.000 | sim | 137.415 |
| fuzz_tpol | on | 10.000 | sim | 137.415 |
| regressao1949 | off | 1.949 | sim | 342.132 |
| regressao1949 | on | 1.949 | sim | 342.132 |

Anotações idênticas nas sessões on e off (SHA-256 de todas as linhas): casos106_e1 sim, casos298 sim, fuzz_t3 sim, fuzz_tl1 sim, fuzz_tpol sim, regressao1949 sim.

Blocos reais (tpol): E1 byte a byte igual à aprovada em 8 de 8 execuções (bloco × sessão, jit off e padrão); saída da R9 inalterada na mesma transação em 8 de 8.
Anotações por bloco e sessão: bloco1/off 5.548; bloco1/on 5.548; bloco2/off 14.484; bloco2/on 14.484; bloco3/off 0; bloco3/on 0; bloco4/off 0; bloco4/on 0.

**G. CE12: mutantes, 1ª rodada (antes dos complementares e da correção do §2.7): MORTO 70; VIVO 7**

| Mutante | Componente | Descrição | Resultado |
|---|---|---|---|
| MN16 | NOME | OAuth não é uma palavra | VIVO |
| MQ07 | POS | chave de construtor sem conferir posição par | VIVO |
| MG13 | DIN | FRAG junta literais através da variável | VIVO |
| MG14 | DIN | atribuição sem exigir expressão inteira | VIVO |
| MA03 | ALIN | marcador em qualquer posição cobre | VIVO |
| MA05 | ALIN | texto com [omitido não é barrado | VIVO |
| MA06 | ALIN | candidata nula não é barrada | VIVO |

**G. CE12: mutantes, rodada final: MORTO 70; MORTO_SO_COMPLEMENTAR 6; VIVO 1**

| Mutante | Componente | Descrição | Resultado |
|---|---|---|---|
| MN16 | NOME | OAuth não é uma palavra | MORTO_SO_COMPLEMENTAR |
| MQ07 | POS | chave de construtor sem conferir posição par | MORTO_SO_COMPLEMENTAR |
| MG13 | DIN | FRAG junta literais através da variável | MORTO_SO_COMPLEMENTAR |
| MG14 | DIN | atribuição sem exigir expressão inteira | MORTO_SO_COMPLEMENTAR |
| MA03 | ALIN | marcador só cobre a mesma posição (fenda com mesma quantidade de unidades) | MORTO_SO_COMPLEMENTAR |
| MA05 | ALIN | texto com [omitido não é barrado | MORTO_SO_COMPLEMENTAR |
| MA06 | ALIN | candidata nula não é barrada | VIVO |

**H. CE13: desempenho nos blocos reais (tpol), execução publicada em resumo-blocos-e2.json** (razão = (t_r9 + t_E1+E2) / t_r9; meta ≤ 2 e total < 30 s)

| Bloco | Sessão | t_r9 (s) | E1+E2, jit off (s) | E1+E2, jit padrão (s) | Razão jit off | Razão jit padrão | Total jit off (s) |
|---|---|---|---|---|---|---|---|
| bloco1 | off | 3,84 | 0,34 | 0,33 | 1,09 | 1,08 | 4,18 |
| bloco1 | on | 3,80 | 0,34 | 0,34 | 1,09 | 1,09 | 4,14 |
| bloco2 | off | 1,01 | 0,80 | 0,79 | 1,79 | 1,77 | 1,81 |
| bloco2 | on | 1,01 | 0,81 | 0,79 | 1,80 | 1,78 | 1,82 |
| bloco3 | off | 0,33 | 0,15 | 0,15 | 1,45 | 1,45 | 0,47 |
| bloco3 | on | 0,32 | 0,15 | 0,15 | 1,46 | 1,47 | 0,47 |
| bloco4 | off | 0,33 | 0,14 | 0,14 | 1,42 | 1,42 | 0,46 |
| bloco4 | on | 0,35 | 0,14 | 0,14 | 1,38 | 1,38 | 0,49 |
<!-- fim: tabela-resultados-e2.md -->

**Teste de comportamento × conferência.** Os resultados A, B, C, D e E são **testes de comportamento**: comparam a
saída da E2 com uma expectativa congelada antes do código (A, C) ou com o próprio PostgreSQL (D, E). B é teste de
comportamento com expectativa escrita depois do código (não cego, ver §5). F e o CE13 são verificações de
não interferência e de desempenho. Nada aqui é "conferência de consistência" do desenho.

### 3.1 CE13 (desempenho)

Tabela H acima (gerada). Os tempos variam entre execuções. A reprodução mede de novo e confere só a meta. **A margem do bloco 2 é pequena**
(razão entre 1,63 e 1,89 depois da 3ª reescrita; uma execução em `e7af14c` deu 2,08).

## 4. Correções feitas depois da 1ª execução (todas registradas em commit)

1. **P28 (PAPEL), achado pela 1ª execução** (`resultado-casos-e2-1a-execucao.tsv`: 2 falhas, P28 on/off). A
   referência anotada não incluía a cláusula `UESCAPE 'x'` de um `U&"…"`. Corrigido em `sb2_sref`: o fim da
   referência vai até o literal do `UESCAPE`. Nenhum outro caso mudou.
2. **Desempenho (sem mudança de comportamento).** A 1ª versão levava ~10 s no bloco 2 e mais de 4 min na
   regressão de 1.949 entradas. Duas causas:
   - **Estimativa do planejador.** O lexer da E1 (`regexp_matches` com `'g'`) é estimado em ~40 linhas; no bloco 2
     são 6.606 tokens. Com isso o PG escolhia laço aninhado em junções de CTEs grandes (quadrático).
     **Correção:** buscas por chave (id, leitura, k) feitas por agrupamento ou janela sobre a união das fontes,
     sem junção entre tabelas grandes; léxico agregado por termo; e um fator de correção de estimativa de 30 em
     `sb2_s` (junção com uma constante de 1 linha estimada em 30, comentada no código).
   - **JIT.** Com fator de correção alto (1.000), o custo estimado passava de 5·10¹⁰ e o JIT do PG compilava
     ~2.000 funções com otimização: **~33 s** por bloco. Com o fator 30 e a troca de `regexp_split_to_table` por
     `unnest(regexp_split_to_array(…))` (mesma ordem, estimativa de 100 em vez de 1.000 linhas), o custo estimado
     ficou entre ~10 mil e ~40 mil, abaixo de `jit_above_cost` (100 mil, padrão do PG): **o JIT não dispara**.
   - **3ª reescrita, depois da falha do CE13 na fase 1 em `e7af14c`.** A classe 5.3 de um nome depende só do tipo
     (identificador ou literal) e do texto. A 1ª versão classificava cada ocorrência; agora `sb2_n1`…`sb2_n9`
     classificam cada par distinto (tipo, texto) uma vez e `sb2_nome` junta o resultado a cada ocorrência. No bloco 2
     (4.298 ocorrências) o perfil do `count(*)` de `sb2_anot` caiu de ~1,06 s para ~0,74 s. A mediana passou de 3 para
     5 execuções para reduzir o efeito de variação da máquina; a meta (≤ 2) não mudou.
   - **Regressão de plano achada e corrigida antes do commit.** Com a 3ª reescrita, a estimativa de linhas de
     `sb2_nome` caiu, e o PG passou a juntar a saída NOME com `sb2_s` por (id, modo) com filtro em k (junção por
     intercalação com produto dentro de cada entrada): os 106 casos da E1 (uma entrada tem ~100 mil nomes) passaram
     de ~110 s para mais de 10 min. Correção: `sb2_nome` agora junta os valores por nome às ocorrências por janela
     sobre a união (sem junção), e o token de cada nome virou coluna materializada (`sb2_nomek.k_alvo`), juntada com
     `sb2_s` por (id, modo, k). Voltou a ~110 s.
   - **Prova de que nada mudou:** a saída completa de `sb2_anot` (298 casos on/off e blocos 1 e 2) foi comparada
     linha a linha antes e depois de cada reescrita: idêntica (mesmo SHA-256).
3. **§2.7 passo 4 (ALIN), achado pela análise dos mutantes sobreviventes.** A 1ª versão cobria "posição a
   posição" quando a fenda tinha o mesmo número de unidades no texto e na candidata. O desenho diz: **"Uma fenda
   com marcador cobre todos os literais constantes da fenda"**. A versão 1 era mais restritiva que o desenho
   (divergência minha, não do desenho). Foi alinhada ao texto do desenho. Nenhuma anotação dos 298 casos nem dos
   blocos 1 e 2 mudou (a situação não ocorre neles); o complementar CX05 cobre o ponto.
4. **Harnesses (não mudam a E2):**
   - fuzz: a 1ª referência do PG rodava todos os itens num arquivo só, e um literal sem fecho engolia os
     seguintes. Agora cada item roda isolado num bloco `DO` (item entre aspas de dólar, SQL dinâmico, exceção =
     recusa) e a referência é **por token** (o mesmo token que a E2 anotou). Valores trafegam em hexadecimal dos
     bytes do servidor, porque o cliente convertia `\r` em `\n`;
   - `mede-blocos-e2.py`: corrigida a extração das folhas de teste do `mede-blocos-e1.py` (deslocamento de 1).
   - `mutantes-e2.py`: o detalhe de erro registrava o caminho temporário do psql (`/tmp/tmpXXXX/q.sql`), o que fez a
     fase 1 em `d878d2c` falhar (19/20). Agora grava `<tmp>/q.sql`. O resultado de cada mutante não muda.

## 5. Mutantes (CE12)

77 mutantes escritos antes da 1ª execução (`45e1107`). Cada um troca um trecho único do código, regenera a sombra
e roda os 298 casos (on/off), os 1.387 nomes, a codificação e, na rodada final, os complementares.

- **1ª rodada:** 70 mortos, 7 vivos (MN16, MQ07, MG13, MG14, MA03, MA05, MA06). Preservada em
  `resultado-mutantes-e2-1a-rodada.tsv`.
- **Análise dos 7 vivos:**
  - MA03 revelou a divergência do §2.7 passo 4 (§4, item 3). O mutante foi redefinido como "marcador só cobre a
    mesma posição", isto é, a regra antiga.
  - MN16, MQ07, MG13, MG14, MA03 e MA05 não eram equivalentes: faltava caso que distinguisse. Foram escritos 7
    casos complementares (`casos-complementares-e2.tsv`, CX01–CX07), **depois** do código e dos mutantes,
    portanto **não cegos**. O esperado de cada um vem do texto do desenho, citado na coluna `justificativa`.
    Todos passam com o código final.
  - **MA06 é equivalente quanto à classe.** Com candidata nula, o lexer não produz token de candidata; o esqueleto
    da candidata é nulo. Se o texto tem esqueleto, "esqueleto diferente" dá INDETERMINADO. Se não tem, toda fenda
    fica sem unidade na candidata e vira "incompatível", que também dá INDETERMINADO. A classe é sempre
    INDETERMINADO, com ou sem a linha mutada. O motivo anotado (`candidata_nula`) vem de outra expressão, que o
    mutante não toca.
- **Rodada final:** ver tabela G. Mortos pelos testes congelados, mortos só pelos complementares (coluna
  `MORTO_SO_COMPLEMENTAR`) e o equivalente MA06 vivo.
- **Ajustes de texto de mutante** (o código mudou depois de `45e1107`, a intenção do mutante não): MQ04
  (`sb2_lex` → `sb2_lexfsp`), MA03 (redefinido, acima), MA07 (`null::int` → `nullif(0, 0)`, para não ser morto
  pela leitura estática por um motivo alheio ao mutante); MN17 (chave `c.id, c.modo, c.ref` → `c.tipo_nome, c.txt`, depois da 3ª reescrita).

## 6. Interpretações adotadas onde o desenho não fixa o detalhe

Nenhuma muda expectativa congelada. Todas valem para os 298 casos e os complementares.

1. **DIN:** o caso examina o 1º segmento, por posição, que tem corrida de literais constantes; sem nenhum, o 1º
   segmento.
2. **Segmento:** cadeia `||` com operando não constante, ou marcada como dinâmica pela E1 (`sb_dinamico`, G01/G02),
   ou chamada `concat`/`concat_ws` com argumento não constante (R-C1).
3. **FRAG:** examina as corridas de literais constantes consecutivos (literal isolado = corrida de 1). Literais
   separados por variável não se juntam (CX03).
4. **ALIN:**
   - `||` entre duas unidades de fenda liga a corrida (colapso, A05);
   - fenda com marcador cobre todos os literais constantes da fenda (§2.7 passo 4);
   - sem marcador: mesma quantidade de unidades = não coberto; quantidade diferente = incompatível
     (INDETERMINADO);
   - literais contados = os da extensão de cadeias `||` com 2 ou mais operandos e de chamadas
     `concat`/`concat_ws`.
5. **Associação:** a ordem das regras em `sb2_assoc0`; a chave ancestral é usada quando a chave irmã não é
   sensível e há ancestral sensível.
6. **Motivos de INDETERMINADO fora da lista do desenho:** "qualquer outra situação" recebe `sem_alvo` (CX04, IS NULL
   depois do segmento). O desenho não nomeia esse motivo.
7. **Motivos extras de DOBRA:** `nao_decodificavel` e `nao_expressao`.
8. **Passo 7 da 5.3:** QUALIFICADOR_AUTHORIZATION não conta como "algum tipo".
9. **PAPEL:** a referência inclui a cláusula `UESCAPE 'x'`.

## 7. Limitações e riscos que ficam

1. **CE13 com margem pequena no bloco 2** (razão ~1,63 a 1,89 depois da 3ª reescrita; 2,08 numa execução anterior). Variação de máquina ainda pode passar de 2.
2. **JIT em produção.** O custo estimado ficou abaixo de `jit_above_cost` padrão (100 mil). Se produção usar
   limiar menor, o JIT pode disparar e somar segundos. A configuração de JIT de produção **não foi consultada**.
3. **Superlinearidade residual.** A regressão de 1.949 entradas (~100 mil tokens) leva ~200 s por sessão. Os
   blocos reais levam menos de 1 s, mas um bloco muito maior que os atuais pode crescer mais que linearmente.
4. **Fator de correção de estimativa (30).** É um artifício de planejamento: não muda o resultado (provado pela
   saída idêntica), mas depende do comportamento do planejador do PG 16 local. Produção é PG 17.6 (informado pelo
   titular); o plano lá não foi medido.
   O plano é sensível a estimativas: na 3ª reescrita, uma estimativa menor de `sb2_nome` multiplicou por mais de 5
   o tempo dos 106 casos da E1 (§4). Entradas muito diferentes das medidas podem cair num plano ruim.
5. **Exercício durante o desenvolvimento.** Antes do commit `45e1107`, casos isolados de NOME, DIN e ALIN foram
   rodados para depurar o código. A 1ª execução **completa** foi depois do registro do código e dos mutantes, mas
   ela não é cega para esses componentes.
6. **Complementares não cegos** (CX01–CX07), escritos depois de ver os mutantes vivos.
7. **Motivos de INDETERMINADO** fora da lista do desenho (§6, item 6) são rótulos meus.
8. **`normalize`** exige PG ≥ 13; produção é 17.6 (informado pelo titular, não consultado por mim).
9. **PG local 16.15**, produção 17.6.

## 8. Reprodução (CE16)

```
PSQL="runuser -u postgres -- psql" bash verifica-reproducao-e2.sh <pasta auditoria/ do commit 2e59ed3>
```

Requer Postgres local com os bancos `t3` (UTF8), `tl1` (LATIN1) e `tpol` (SQL_ASCII, objetos reais reproduzidos na
R9A), e esta pasta num checkout git da branch. Tempo aproximado: 1 h (mutantes ~10 min, E1 inalterada ~15 min, blocos ~5 min).

Protocolo em duas fases, igual ao do desenho:

1. commit de conteúdo;
2. **fase 1:** `MODO=gerar` no commit de conteúdo, saída no `reproducao-e2.log` (cabeçalho com o commit e o
   SHA-256 de cada arquivo); commit de evidência 1;
3. **fase 2:** modo estrito no checkout da evidência 1, saída acrescentada ao log: o diff entre o commit de
   conteúdo e o HEAD só pode tocar o log e o `SHA256SUMS`, e os SHA-256 do log têm de bater; commit de
   evidência 2 (só log e `SHA256SUMS`).

As saídas com tempo medido (`resumo-blocos-e2.json`, `resumo-e1-inalterada-e2.json`) são regeneradas numa pasta
temporária e comparadas com as publicadas sem os tempos. Os arquivos `*.log` exigem `git add -f` (o `.gitignore`
do repositório ignora `*.log`).

## 9. Arquivos

| Arquivo | Papel |
|---|---|
| `sombra-e2.base.sql` → `sombra-e2.sql` | Código da E2 (fonte) e sombra E1+E2 gerada |
| `gera-sombra-e2.py` | Gerador + leitura estática (CE14) |
| `sombra_comum_e2.py` | Utilitários dos harnesses |
| `testa-casos-e2.py` → `resultado-casos-e2.tsv` | Teste de comportamento dos 298 casos |
| `resultado-casos-e2-1a-execucao.tsv` | 1ª execução completa, antes da correção do P28 |
| `casos-complementares-e2.tsv`, `testa-complementares-e2.py` → `resultado-complementares-e2.tsv` | Complementares pós-mutantes |
| `testa-nomes-e2.py` → `resultado-nomes-e2.tsv` | 111 nomes do v3 + 1.276 do inventário |
| `testa-codificacao-e2.py` → `resultado-codificacao-e2.txt` | X01–X10 em UTF8, LATIN1 e SQL_ASCII |
| `testa-fuzz-e2.py` → `resumo-fuzz-e2.json` | CE1/CE11 |
| `testa-e1-inalterada-e2.py` → `resumo-e1-inalterada-e2.json` | CE8/CE10 |
| `mede-blocos-e2.py` → `resumo-blocos-e2.json` | CE8 nos blocos reais e CE13 |
| `mutantes-e2.py` → `resultado-mutantes-e2.tsv`, `resultado-mutantes-e2-1a-rodada.tsv` | CE12 |
| `gera-tabela-e2.py` → `tabela-resultados-e2.md` | Tabela da §3 |
| `verifica-reproducao-e2.sh`, `reproducao-e2.log` | Reprodução |
| `reproducao-e2-fase1-d878d2c.log` | Fase 1 que falhou (19/20) no commit `d878d2c`, preservada |
| `reproducao-e2-fase1-e7af14c.log` | Fase 1 que falhou (19/20, CE13) no commit `e7af14c`, preservada |
| `SHA256SUMS` | SHA-256 de todos os arquivos da pasta |
| Arquivos do congelamento `145e5a2` | Ver `CONGELAMENTO-E2.md` (inalterados) |
