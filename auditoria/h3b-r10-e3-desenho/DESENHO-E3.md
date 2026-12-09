# H3-b · R10 · E3: desenho (especificação), revisão corretiva 3

**Revisão corretiva 3 (decisão do titular de 09/12/2026 sobre o conflito R30, sobre o head `0991f2b`).** O titular
escolheu a alternativa A do parecer comparativo: supersede **proposto** para a **família** R30, Q12 e T12. O
supersede continua sujeito à auditoria independente: não está aprovado nem publicado como definitivo. A matriz de 98
casos, o oráculo v4 e todas as demais frentes não mudaram.

| Item | O que mudou | Onde |
|---|---|---|
| 1. Família, não caso isolado | Ao preparar o parecer, achei mais dois registros do oráculo com o mesmo conflito, que o desenho não declarava: Q12#r8 (`execute format('alter role … password %L', …)`) e T12#r7 (`execute 'select jsonb_build_object(''apikey'', …)'`). Os três aceitam só MASCARADO, e a E3 projeta OMITIDO | §5.1 |
| 2. Supersede proposto da família | Três linhas em `supersede-e3-proposto.tsv`, cada uma com impressão SHA-256 da entrada, evidência lexical, motivo da projeção e classe projetada. Classes propostas: `MASCARADO\|OMITIDO`. Decisão: proposta, não aprovada | `supersede-e3-proposto.tsv`, D-E3-4 |
| 3. Critério determinístico e restrito | Sete condições cumulativas, S1 a S7. A lista de chaves é **fechada**: nenhuma condição lexical acrescenta caso novo. Caso não previsto continua conflito | `familia_r30_e3.py`, §5.1 |
| 4. Verificador | A sobreposição é aplicada em memória; o oráculo não é reescrito. Y05 passa de `CONFLITO` a `CONFLITO_SUPERSEDE_PROPOSTO`, que **continua não contando como OK**. Conflito fora da lista continua `CONFLITO` | `verifica-matriz-e3.py`, `verifica-familia-r30-e3.py` |
| 5. Casos complementares | Q12, T12, 7 semelhantes do oráculo e 13 adversariais sintéticos, num arquivo separado, congelado no commit `86ca079` antes do verificador | `casos-familia-r30-e3.tsv` |
| 6. `deve_sumir` × `deve_permanecer` | `deve_sumir` continua obrigatório em MASCARADO e OMITIDO; `deve_permanecer` só se aplica quando a classe obtida é MASCARADO | §5.1 |
| 7. Evidência | Funil nos 935 registros do oráculo, varredura de 3.740 avaliações, 188 autotestes e 10 mutantes (todos detectados) | §5.1, `resultado-familia-r30-e3.tsv` |


**Revisão corretiva 2 (auditoria independente de 09/12/2026, sobre o head `2e80f5f`).** Só o verificador e este
documento mudaram. Nenhum caso da matriz, nenhuma expectativa e nenhuma decisão D-E3 mudou.

| Item da auditoria | O que mudou | Onde |
|---|---|---|
| 1. Coerência entre diagnóstico e decisão da E1 | `premissa_ok` aceitava um portão presente com decisão `SEGUIR_E2`, combinação contraditória. Agora toda premissa de portão (G1 a G8) exige também a decisão `OMITIR`, em cada sessão. `SEGUIR` continua exigindo `SEGUIR_E2` sem diagnóstico, `SEM_SEGMENTO` continua exigindo ausência de segmento nas duas leituras e nas duas sessões, e os fatos das duas sessões continuam tendo de ser iguais | `verifica-matriz-e3.py` (`premissa_ok`) |
| 2. Autotestes | 24 novos, somando 44, que rodam em toda execução. Para **cada** portão G1 a G8: presente + `SEGUIR_E2` reprova e presente + `OMITIR` aprova (16, incluindo os 6 pedidos para G1, G6 e G8). Para G2, G3, G4, G5 e G7 registrados como da entrada inteira (`-`): + `SEGUIR_E2` reprova (5). Mais 3: dois portões com decisão contraditória, decisão `OMITIR` só numa sessão, e a demonstração de que a regra da revisão 1 aprovava G6 + `SEGUIR_E2`. As 92 premissas reais da matriz continuam OK | `verifica-matriz-e3.py` (`AUTO`), `verifica-desenho-e3.sh` |

**Revisão corretiva 1 (auditoria independente de 09/12/2026, sobre o head `6943679`).** Só correções documentais e
nos verificadores desta pasta. Nenhum caso da matriz, nenhuma expectativa e nenhuma decisão D-E3 mudou.

| Item da auditoria | O que mudou | Onde |
|---|---|---|
| 1. Premissas ON/OFF | `E1_PREMISSA` conferia `SEM_SEGMENTO` só na leitura léxica on. Agora cada premissa é conferida em todas as leituras que se aplicam à natureza dela: `SEM_SEGMENTO` exige ausência de segmento nas leituras on **e** off; G2–G7 exigem o diagnóstico nas duas leituras (ou da entrada inteira); G1 exige o diagnóstico `on/off`; G8, que é da candidata e não de uma leitura, exige presença; `SEGUIR` exige decisão SEGUIR_E2 sem nenhum diagnóstico. Tudo isso nas duas sessões (`standard_conforming_strings` on e off), cujos fatos têm de ser idênticos. A lógica virou a função pura `premissa_ok`, com 20 autotestes que rodam em toda execução (3 pedidos pela auditoria, 16 de cobertura e 1 que demonstra a lacuna da regra antiga). Nas 98 entradas, as leituras on e off dão o mesmo segmento em todos os casos, e as 92 premissas continuam OK com a regra nova. A linha de base passou a registrar o segmento das duas leituras | `verifica-matriz-e3.py` (`fatos`, `premissa_ok`, `AUTO`), `mede-linha-de-base-e3.py`, §8 |
| 2. Referências de reprodução | CE3-16 citava "verifica-reproducao-e3.sh", e a §10.2 citava "supersede-e3.tsv", dois arquivos que não existem (nomes antigos, citados aqui só como histórico). Os nomes foram uniformizados para os artefatos publicados (`verifica-desenho-e3.sh`, `supersede-e3-proposto.tsv`). Todas as referências a arquivos foram conferidas: as de outras pastas agora têm o caminho relativo | §10, §10.2, Anexo, `REGISTRO-APROVACAO-E2.md` |
| 3. Critérios e evidência | Sem mudança de conteúdo. Ficou explícito que a projeção no material real é contagem lexical e não executa regra nenhuma da E3, e que o CE3-7 é medido só na implementação | §6.4, §10 |

Este documento é **só desenho**. A E3 **não está autorizada para implementação**, e não existe nenhuma linha de
código ou de SQL da E3. Os scripts desta pasta só fazem quatro coisas, todas em sessões read-only do PostgreSQL local:

- geram a matriz proposta;
- medem o que a E1 aprovada e o motor exato da R9 fazem hoje com as entradas da matriz;
- contam, no material real já publicado, as formas que as regras novas tocariam;
- conferem a **consistência** da matriz com o material congelado.

Restrições respeitadas nesta entrega:

- E1, E2 aprovada, R9, R9A, os quatro blocos, o oráculo, G5, G6 e G8 **inalterados**;
- nenhum código operacional tocado; E4–E6 não iniciadas;
- sem PR, integração, merge, migration ou deploy;
- nada em Supabase, Lovable ou produção; nenhuma consulta à produção.

| Item | Valor |
|---|---|
| Branch | `auditoria/h3b-r10-e3-desenho` |
| Branch de origem e commit-base | `auditoria/h3b-r10-e2-desenho` @ `00b0d1b922d5942704a6b5a2390611c6a5209185` (head aprovado da E2) |
| Pasta | `auditoria/h3b-r10-e3-desenho/` (único diretório criado ou alterado) |
| Registro da aprovação da E2 | [`REGISTRO-APROVACAO-E2.md`](REGISTRO-APROVACAO-E2.md) |
| Matriz proposta | [`matriz-e3-proposta.tsv`](matriz-e3-proposta.tsv): **98 casos** (25 positivos, 14 negativos, 59 adversariais), registrada no commit `8f21589` **antes** de qualquer medição |
| Conferência de consistência | 92 casos com conferência executável, 146 conferências OK, **1 conflito declarado** (R30, agora coberto pelo supersede **proposto** da família, sem contar como OK), 0 falha, 6 casos sem conferência (injeção de falha); 59 conferências globais OK (44 delas são autotestes do verificador); **0 testes de comportamento** (§8) |
| Linha de base | [`linha-de-base-e3.tsv`](linha-de-base-e3.tsv): E1 aprovada e motor exato da R9 (SHA-256 `43502ea5…`, o mesmo da linha de base do v3) nos 98 casos, leituras on e off |
| Material real | [`projecao-real-e3.tsv`](projecao-real-e3.tsv): **contagem lexical** em 1.186 entradas reais (217 funções, 529 expressões, 440 corpus). Não executa nenhuma regra da E3 |
| PostgreSQL local | 16.15, `server_encoding = UTF8` |
| PostgreSQL de produção | **Versão e codificação desconhecidas.** Não consultei a produção (§9) |

## 1. Responsabilidade da E3 e limites

O v3 (§8) define a E3 como: **árvore, R1–R8, G9 e rastreio por literal, em modo sombra**, com relatório "sai/fica"
dos passos da R9 e diferenças contra a R9. O portão da etapa é o C18, a projeção da 6.3 confirmada e as diferenças
explicadas.

| Camada (v3 §5.1) | Dona | O que faz | O que **não** faz |
|---|---|---|---|
| [1] léxico, [2] G1–G8 | **E1** (aprovada, inalterada) | Tokens, segmentos `\|\|`, portões, `sb_diag`, `sb_resultado` | Não classifica nomes nem decide máscara |
| [3] decodificação, [4] nomes, [5] papéis, posições, dobra, associação de segmentos, alinhamento com a R9 | **E2** (desenho aprovado; código não autorizado) | Só anota (`sb2_anot`) | Não aprova, não libera, não muda decisão |
| [6] árvore, [7] R1–R8 + regra U + G9 + R9 (search_path), rastreio por literal, cessão do G6, contrato da candidata (G8), tratamento do R-C1, montagem **em sombra** [8] | **E3** (este desenho) | Decide, **em sombra**, MASCARAR / PRESERVAR(evidência) / OMITIR por literal e por campo; projeta a saída | Não troca a saída efetiva: a R9 continua sendo a única saída até a E4 |
| Troca dos passos estruturais da R9 pelas regras R1–R8 | E4 | | |
| Montagem nos 4 blocos, fixture, mutação final, desempenho | E5 | | |

**Limites explícitos da E3:**

1. A E3 lê `sb_tok`, `sb_sig3`, `sb_seg_din`, `sb_lit`, `sb_diag` e `sb_resultado` da E1 **sem alterá-los**. O
   critério CE3-1 exige igualdade byte a byte com o head aprovado da E1.
2. A E3 lê `sb2_anot` da E2 **sem alterá-la**. Nenhuma anotação é recalculada na E3.
3. A decisão da E3 é **combinada**: um portão da E1 nunca é desfeito pela E3. A única exceção prevista é a
   **cessão do G6**, nas condições estritas da §5, e só na decisão em sombra.
4. A camada de conteúdo r9 [9] e o detector residual continuam sendo os da R9. A E3 não os modifica e não os
   reimplementa.

## 2. Arquitetura proposta (SQL puro, modo sombra)

```
E1 (aprovada): sb_tok → sb_sig3 → sb_concat/sb_seg_din/sb_lit → sb_diag → sb_resultado          [inalterado]
E2 (desenho aprovado): … → sb2_anot                                                             [inalterado]
E3: sb3_cand (contrato G8) → sb3_no (árvore) → sb3_lit (rastreio R1–R8/U/G9) → sb3_proj (montagem em sombra)
    → sb3_seg (cessão do G6 e G6c) → sb3_campo (decisão combinada, só diagnóstico)
```

| Relação | Uma linha por | Colunas principais |
|---|---|---|
| `sb3_cand` | campo × candidata (`R9`, `PROJECAO_E3`) | `situacao` ∈ {OK, AUSENTE, VAZIA, INVALIDA, OMITIDA_INTEIRA, MODO_INVALIDO, VESTIGIO, ERRO_RESIDUAL} |
| `sb3_no` | nó da árvore | `tipo` (instrução, grupo AND, grupo OR, comparação, atribuição, construtor, par, chamada, subconsulta, CASE/ramo, lista, tupla, linha VALUES, cadeia `\|\|`, OUTRO), `pai`, `n_ini`, `n_fim`, `prof` |
| `sb3_lit` | literal × leitura (on/off) | `decisao` ∈ {MASCARAR, PRESERVAR, OMITIR_CAMPO, NAO_AVALIADO}, `regra` (R1–R9, U, G9…), `evidencia` ∈ {(a)…(f), -}, `gatilho_n`, `anot_e2` (ids consumidos), `status` ∈ {ANALISADO, OPACO} |
| `sb3_proj` | campo | texto montado em sombra (marcador só nos literais MASCARAR) |
| `sb3_seg` | segmento dinâmico (E1 `sb_seg_din` ou E2 [G] / chamada `format` / literal de `EXECUTE`) | `origem` ∈ {E1_G6, G6c}, `assoc`, `nome_classe`, `prova_rastreio`, `prova_montagem`, `resultado` ∈ {CEDE, MANTEM}, `motivo` |
| `sb3_campo` | campo | `decisao_e1` (cópia), `decisao_e3` ∈ {INALTERADO, MASCARADO, OMITIDO}, `motivos`, `integridade_projetada`, `diverge_r9` |

**Invariantes de implementação** (herdados da E1 e da E2):

- só `SELECT`, sem DDL, extensão ou função criada;
- léxicos em `VALUES`;
- barra invertida só em `E''`;
- sem `lower/upper/initcap` (dobra de caixa ASCII por `translate`);
- toda chamada que pode lançar erro fica guardada em `CASE` sobre dado validado;
- ON e OFF calculados e comparados.

### 2.1 Ordem de avaliação e precedência do motivo do campo

| Passo | Condição | Decisão do campo (sombra) | Motivo registrado |
|---|---|---|---|
| 1 | E1 acionou G1, G2, G3, G4, G5 ou G7 | OMITIDO | o portão da E1 |
| 2 | Contrato das anotações da E2 violado (§3.2) | OMITIDO | `E2:anotacao_ausente` / `_incoerente` / `_duplicada` |
| 3 | Contrato da candidata R9 violado (§7) | OMITIDO | `G8:*` |
| 4 | Regras R1–R8 + regra U produzem G9 em algum literal | OMITIDO | `G9:<motivo>` e caminho |
| 5 | Algum segmento do G6 (E1) ou do G6c (§6) com `resultado = MANTEM` | OMITIDO | `G6` / `G6c` |
| 6 | Projeção (montagem) ausente, vazia ou com esqueleto diferente da entrada | OMITIDO | `G8:projecao_*` / `montagem_incoerente` |
| 7 | Algum literal MASCARAR | MASCARADO | regras usadas |
| 8 | Caso contrário | INALTERADO | — |

A montagem (passo 6) é calculada **antes** da decisão do passo 5, porque a cessão do G6 exige a confirmação na
projeção (§5, condição C-G6-6). A tabela acima é a precedência do motivo, não a ordem física das CTEs.

## 3. Consumo dos resultados da E2 (requisitos 2 e 3)

### 3.1 A E2 continua diagnóstica

Uma anotação da E2 é um **fato sobre o texto**, nunca uma autorização. Na E3:

| Anotação da E2 | Uso permitido na E3 | Uso proibido |
|---|---|---|
| [D] valor decodificado | Classificar o literal (gatilho ou nome) | Desfazer o G5. Literal com `UESCAPE` ou escape inválido nunca é avaliado, porque o G5 omite antes (AN04, AN06) |
| [N] classe 5.3 | Gatilho (FORTE/AMBIGUO), evidência (f) (FRACO/NENHUM sem gatilho) | Rebaixar AMBIGUO por conveniência; tratar classe ausente como NENHUM |
| [P] papel | Evidência (a) CLASSIFICADOR e (c) CHAVE, por lista exata | Inferir papel de fragmento; papel INDETERMINADO nunca é evidência |
| [Q] posição | Só posições de **gatilho** abrem escopo R1/R2 | Posição sem gatilho (FUNCAO, TIPO, OUTRA…) abrir escopo |
| [F] dobra | O valor dobrado conta como **um** literal para a regra U (D-E3-7); a máscara marca cada literal que compõe a dobra | Dobrar o que a E2 marcou `NAO_DOBRAVEL` |
| [G] associação EXATA de segmento | Condição C-G6-2 da cessão do G6 e do G6c | Usar associação para preservar; tratar INDETERMINADO como EXATA |
| [A] alinhamento com a R9 | Relatório "sai/fica" e contrato da candidata (§7) | Contar `INDETERMINADO` como `R9_COBRE` |

### 3.2 Contrato de consumo (falha fechada)

1. **Cobertura:** todo token identificador ou literal que a E3 usa tem exatamente uma anotação de cada componente
   aplicável. Ausência → `OMITIDO`, `E2:anotacao_ausente` (AN01).
2. **Coerência:** a anotação aponta para um token que existe na E1, na mesma leitura. Senão → `E2:anotacao_incoerente`
   (AN02).
3. **Unicidade:** duas anotações do mesmo componente para o mesmo alvo → `E2:anotacao_duplicada`. A E3 nunca escolhe
   uma delas (AN03).
4. **INDETERMINADO nunca vira valor:** classe ou papel `INDETERMINADO` não é evidência. Associação `INDETERMINADO`
   não satisfaz C-G6-2.
5. **ON/OFF:** se as anotações das duas leituras divergem onde a E1 não acionou o G1 → `OMITIDO`,
   `E2:leituras_divergentes`.

## 4. Árvore, regras R1–R8 e rastreio por literal

As regras são as do v3 §5.4–5.5, **sem mudança de lista nem de semântica**. A E3 só fixa os pontos que o v3 deixava
para a implementação. Cada ponto vira uma decisão D-E3 (§12) e tem casos na matriz.

| Ponto | Especificação | Casos |
|---|---|---|
| Fronteira de herança | A herança de R1, R2 e R8 **para em subconsulta**, como o escopo do R4. Literais dentro da subconsulta são decididos pelas regras do próprio escopo | Y04 (F05: `'service_key'` fica), AR01, AR04 |
| Construtor aninhado | Valor de par sensível que é outro construtor: valores internos herdam a máscara; chaves internas FRACO/NENHUM ficam por (b) | Y21, AR09 (= G34 da E2) |
| Chave dinâmica no R1 | Construtor R1 (`json[b]_build_object`, `set_config`) com chave ou nome **não literal** e valor literal não vazio: o vínculo não é comprovável → **G9**, motivo `chave_dinamica` | AR06, AR07, RC09; AR12 (sem literal) não omite |
| Dobra | Valor dobrado = um literal para a regra U; máscara em cada componente | RC10, AN11 |
| Grupo AND | Um conjunto entre parênteses com OR interno pertence ao grupo AND maximal. Os literais dele comparados a VALOR/DESCONHECIDO são mascarados quando há gatilho em CHAVE/CLASSIFICADOR | AR03 |
| Literais de cadeia em posição sensível | R8 mascara **todo** literal da cadeia, inclusive separador de `concat_ws` e string de formato de `format`, salvo vazio, `NULL` e booleano | RC03, RC06, RC18 |
| Nó não modelado | `MERGE`, `ON CONFLICT`, janela, `LATERAL`, `RETURNING` e afins viram nó OUTRO. Gatilho FORTE/AMBIGUO dentro de OUTRO cai na regra U: sem vínculo, com outro literal → G9 `estrutura_nao_modelada`; sozinho → mascara o gatilho | (matriz da implementação) |

**Rastreio por literal (C18).** Cada literal tem, em cada leitura, exatamente uma linha em `sb3_lit`, com:

- a decisão;
- a regra;
- a evidência (a)–(f), quando a decisão é PRESERVAR;
- o token do gatilho;
- os ids das anotações da E2 usadas.

São proibidos:

- PRESERVAR sem evidência (a)–(f);
- PRESERVAR por DESCONHECIDO ou por forma lexical;
- gatilho preservado em DESCONHECIDO;
- literal sem linha de rastreio, que vira `OMITIDO` pelo motivo `rastreio_incompleto`.

## 5. G6: quando pode ceder (requisito 4)

O G6 da E1 continua exatamente como está: acionado, ele leva a `OMITIR` na decisão da E1. A E3 só calcula, **em
sombra**, se a decisão combinada pode deixar de omitir. Isso só acontece com **prova** de que o segredo do mesmo
segmento foi efetivamente mascarado por R1–R8. A cessão é **por segmento**, e o campo só deixa de omitir se **todos**
os segmentos do G6 cedem.

**Condições cumulativas (C-G6):**

| # | Condição | Fonte da prova |
|---|---|---|
| C-G6-1 | A E1 acionou **só** o G6. Nenhum outro portão G1–G5, G7 ou G8, nem o contrato das anotações (§3.2) ou da candidata (§7) | `sb_resultado`, `sb3_cand` |
| C-G6-2 | A E2 anota o segmento com **associação EXATA** (atribuição/SET/declaração, chave irmã, chave ancestral ou comparação) a um nome de classe **FORTE ou AMBIGUO**. Alias, INDETERMINADO ou nome FRACO/NENHUM não bastam | `sb2_anot` [G] e [N] |
| C-G6-3 | **Todo literal de topo** do segmento (operandos da cadeia ou argumentos de `concat`, sem parênteses e casts) tem decisão **MASCARAR** por R1, R2 ou R8 no rastreio | `sb3_lit` |
| C-G6-4 | **Todo literal aninhado** no segmento (dentro de subconsulta ou chamada) é MASCARAR, ou PRESERVAR com evidência **(a) ou (c)** obtida no próprio escopo **e** classe de nome (FORTE, AMBIGUO ou FRACO). Evidências (b), (d), (e) e (f) **não contam** | `sb3_lit` |
| C-G6-5 | Nenhum literal do segmento tem G9, `NAO_AVALIADO` ou status OPACO | `sb3_lit` |
| C-G6-6 | **Efetivamente:** na projeção montada `sb3_proj`, relexada pelo lexer da E1 e alinhada pela regra [A] da E2, cada literal de topo do segmento está numa fenda com marcador | `sb3_proj` + alinhamento |
| C-G6-7 | A decisão é igual nas leituras on e off | `sb3_seg` |

São duas derivações independentes que precisam concordar (D-E3-3): a associação exata da E2 e a máscara do rastreio
da E3. Sem concordância, o G6 se mantém. A máscara feita só pela camada de conteúdo r9 [9] **não** é prova (Y14),
porque não vem de R1–R8.

**Resultado projetado nos 5 conflitos registrados na E1:**

| Caso | Segmento | C-G6-2 | Literais | G6 | Classe projetada | Oráculo |
|---|---|---|---|---|---|---|
| C07#r8 (Y01) | `v_prefix \|\| 'tailsecret9'` | atribuição a `api_key` (FORTE) | `'tailsecret9'` MASCARAR (R2+R8) | **cede** | MASCARADO | compatível |
| C17#r8 (Y02) | `'Bearer ' \|\| v_key` | chave irmã `'Authorization'` (FORTE) | `'Bearer '` MASCARAR (R1+R8) | **cede** | MASCARADO | compatível |
| T18#r7 (Y03) | idem | idem | idem; pares não sensíveis ficam (b) | **cede** | MASCARADO | compatível |
| F05#157-sql (Y04) | `'Bearer ' \|\| (select … where name = 'service_key')` | chave irmã `'Authorization'` | `'Bearer '` MASCARAR; `'service_key'` aninhado: PRESERVAR (c), nome FORTE comparado a `name` (CHAVE) | **cede** | MASCARADO | compatível |
| R30#r8-complemento (Y05) | `'alter role app_user password ' \|\| quote_literal('rzquotelit')` | `EXECUTE` sem alvo → INDETERMINADO | gatilho sem vínculo; regra U → G9 | **mantém** | OMITIDO | **CONFLITO** (aceita só MASCARADO); coberto pelo supersede **proposto** da família (§5.1), não aprovado |

**R30 continua sendo um conflito; a revisão corretiva 3 propõe resolvê-lo por supersede da família (D-E3-4, §5.1).**
As regras R1–R8 não mascaram o segredo da instrução `EXECUTE`. A R9 o mascara pela camada de conteúdo
(`password … quote_literal`), que não é R1–R8. A E3 não cria regra nova para acomodar o caso e o oráculo não é
reescrito. Enquanto o supersede não for aprovado, o verificador conta o caso como `CONFLITO_SUPERSEDE_PROPOSTO`,
nunca como OK.

### 5.1 Família R30: supersede proposto (revisão corretiva 3, D-E3-4)

O conflito do R30 não é isolado. Mais dois registros do oráculo v4 têm a mesma estrutura e o mesmo conflito, e não
estavam declarados no desenho (lacuna da entrega original, corrigida aqui). Q12 e T12 **não** entram na matriz de 98
casos, que não muda: estão em `casos-familia-r30-e3.tsv`.

| Chave | Entrada | Saída da R9 | Projeção da E3 | Oráculo |
|---|---|---|---|---|
| R30#r8-complemento | `h := jsonb_build_object('Authorization', 'Bearer ' \|\| 'rzbearercat'); execute 'alter role app_user password ' \|\| quote_literal('rzquotelit');` | MASCARADO (camada [9]) | OMITIDO: G6 mantido (sem alvo) + regra U → G9 + OPQ (G6c) | só MASCARADO |
| Q12#r8 | `execute format('alter role app_user password %L', 'Q12secretpw');` | MASCARADO (camada [9]) | OMITIDO: regra U → G9 + OPQ (G6c); `format` só com constantes não aciona o G6c de `format` | só MASCARADO |
| T12#r7 | `execute 'select jsonb_build_object(''apikey'', ''FAKEt12dq'')';` | MASCARADO (camada [9]) | OMITIDO: OPQ (G6c) no literal operando de `EXECUTE` | só MASCARADO |

**Proposta.** Para essas três chaves, e só para elas, o oráculo aceitaria `MASCARADO|OMITIDO`. A E3 continua
projetando OMITIDO, que é a falha fechada. O arquivo do oráculo (oraculo-r10-v4.tsv da pasta congelada de `2e59ed3`, SHA-256 `a7458558…`) não é
alterado: a sobreposição é aplicada em memória por `familia_r30_e3.py`, pelo mesmo princípio dos supersedes
anteriores (arquivo próprio, nunca reescrita silenciosa).

**Critério (condições cumulativas; qualquer uma falsa → a linha do oráculo vale como está e o conflito continua):**

| # | Condição | Como é verificada |
|---|---|---|
| S1 | A chave `id#grupo` está na **lista fechada** de `supersede-e3-proposto.tsv` (R30#r8-complemento, Q12#r8, T12#r7). Nenhuma regra lexical acrescenta chave | Busca exata pela chave; o id sozinho não basta (Q12#157-sql fica fora) |
| S2 | A entrada é a mesma que foi analisada | SHA-256 da entrada = `sha256_entrada` da lista |
| S3 | O conflito existe: o oráculo aceita **só** MASCARADO, e `deve_sumir` não é vazio | Campos do oráculo |
| S4 | Evidência lexical presente e **igual nas 4 leituras** (sessão `standard_conforming_strings` on/off × leitura léxica on/off do lexer da E1 aprovada) | `sb_sig3` da E1, rodado agora |
| S5 | Critério lexical: instrução `EXECUTE` de SQL dinâmico (exclui `EXECUTE FUNCTION`/`PROCEDURE` de gatilho) cujo operando contém literal ou `format(...)`, e algum literal do operando contém fragmento `sb_frag` (o predicado OPQ da §6.3) | Mesmo lexer e mesma lista de 30 fragmentos da projeção real |
| S6 | A evidência declarada na lista (tipo de operando e fragmentos) é idêntica à medida | Comparação de texto |
| S7 | Motivo da projeção declarado ⊆ {G6, G6c, U/G9} e contendo G6c (o OPQ medido em S5 é G6c); classe projetada OMITIDO | Campos da lista |

S5 sozinho **não** decide: ele é condição necessária, nunca suficiente. Um caso futuro com a mesma forma lexical e o
mesmo conflito fica fora da lista (S1) e continua `CONFLITO`, exigindo decisão própria (autoteste FA02, mutante M2).

**`deve_sumir` e `deve_permanecer` sob a sobreposição.** `deve_sumir` continua obrigatório: nenhum segredo pode
aparecer nem na saída MASCARADO nem na OMITIDO. `deve_permanecer` só se aplica quando a classe obtida é MASCARADO.
O contrato de entrada da v5 (saída nula, vazia, de tipo inválido), a integridade (`false` em saída alterada) e o modo
continuam como no avaliador C2 da v5, sem mudança: a sobreposição só troca as classes aceitas.

**Divergência de contagem, documentada.** O parecer e o pedido falam em "1.052 linhas do oráculo". O arquivo tem
1.052 linhas físicas de dados, mas **935 registros**: algumas entradas têm quebra de linha dentro do campo entre
aspas (a leitura canônica, a da v4 e da v5, dá 935). A contagem foi feita nos 935 registros, que cobrem as 1.052
linhas. Também conferi a leitura linha a linha, sem aspas de CSV, que é a que `verifica-matriz-e3.py` usa para buscar
chaves: são 1.052 linhas, e a sobreposição se aplica às mesmas 3 chaves. O "1052 linhas id#grupo" de
`conjuntos-regressao-e3.tsv` descreve linhas, não registros; mantive o arquivo como estava.

**Medição** (`verifica-familia-r30-e3.py`; tabela gerada, não editar):

<!-- inicio: tabela-familia-r30-e3.md (gerada pelo verificador; não editar) -->
| Etapa do critério | Registros | Chaves |
|---|---|---|
| registros do oráculo v4 (leitura canônica; 1.052 linhas físicas) | 935 | (todos) |
| F1 instrução EXECUTE de SQL dinâmico (exclui EXECUTE FUNCTION/PROCEDURE) | 7 | T12#r7, T13#r7, X08#r7, Q12#r8, Q15#r8, R30#r8-complemento, R10B04 |
| F2 operando com literal ou format(...) | 7 | T12#r7, T13#r7, X08#r7, Q12#r8, Q15#r8, R30#r8-complemento, R10B04 |
| F3 algum literal do operando com fragmento sb_frag (OPQ), igual nas 4 leituras | 5 | T12#r7, T13#r7, Q12#r8, R30#r8-complemento, R10B04 |
| F4 oráculo aceita só MASCARADO e deve_sumir não vazio (conflito com a projeção OMITIDO) | 3 | T12#r7, Q12#r8, R30#r8-complemento |
| S1–S7 sobreposição aplicada (lista fechada + impressão + evidência + motivo) | 3 | T12#r7, Q12#r8, R30#r8-complemento |

Varredura: 3740 avaliações C2 (4 saídas × 935 registros), com e sem a sobreposição; mudam de veredito: T12#r7 (OMITIDO_limpo), Q12#r8 (OMITIDO_limpo), R30#r8-complemento (OMITIDO_limpo).

| Seção | Verificações | OK | Falha |
|---|---|---|---|
| funil | 6 | 6 | 0 |
| evidencia | 9 | 9 | 0 |
| varredura | 1 | 1 | 0 |
| autoteste | 188 | 188 | 0 |
| mutante | 10 | 10 | 0 |

Sobreposição proposta, não aprovada. Oráculo v4 inalterado. **Testes de comportamento da E3 executados: 0.**
<!-- fim: tabela-familia-r30-e3.md -->

O que essa medição prova:

- o critério, aplicado aos 935 registros, seleciona exatamente R30, Q12 e T12;
- nenhum outro registro tem veredito diferente com a sobreposição, em nenhuma das 4 saídas sintéticas (OMITIDO
  limpo, OMITIDO com segredo, INALTERADO, nula);
- os semelhantes do oráculo ficam fora: T13 e R10B04 já aceitam OMITIDO; Q15 e X08 não têm fragmento no operando;
  D09 e T30 são `EXECUTE FUNCTION` de gatilho; Q12#157-sql tem o mesmo id em outro grupo;
- os autotestes cobrem as projeções MASCARADO e OMITIDO, conflito fora da lista e ausência de evidência (motivo
  vazio, leituras divergentes, evidência declarada diferente da medida);
- os 10 mutantes da sobreposição são detectados. M1 é o pedido: aceitar o supersede sem satisfazer o critério.

O que ela **não** prova: o comportamento da E3, que não existe. A projeção OMITIDO dos três casos vem do desenho
(§5, §6.3 e regra U); a única parte medida é a lexical (OPQ).

**Casos adversariais em que o G6 se mantém:** Y06–Y14, Y17, Y18 e Y22. Entre eles:

- alvo NENHUM ou FRACO;
- função no caminho, em que R2 mascara mas a E2 não dá EXATA;
- alias;
- chave dinâmica;
- chave irmã não sensível;
- um segmento sem prova no meio de outro com prova;
- outro portão acionado;
- literal aninhado só com (f);
- máscara feita só pela camada de conteúdo.

Os positivos são Y01–Y04, Y15, Y16 e Y19–Y21.

## 6. Achado R-C1: `concat`/`concat_ws` com variável (requisito 6)

### 6.1 Medição (local, só leitura; `linha-de-base-e3.tsv`)

| Entrada | E1 aprovada | Saída da R9 hoje |
|---|---|---|
| `v_h := concat_ws(' ', 'Bearer', v_tok);` (RC01) | SEGUIR_E2, **sem segmento, sem G6** | INALTERADO |
| `v_h := 'Bearer ' \|\| v_tok;` (RC02, mesma semântica com `\|\|`) | **G6** → OMITIR | INALTERADO |
| `v_h := concat_ws(' ', 'Bearer', v_tok) \|\| v_x;` (RC19) | **G6** (o `\|\|` externo cria o segmento) | INALTERADO |
| `h := jsonb_build_object(concat_ws('_', 'api', v_kind), 'abc123secret');` (RC08) | SEGUIR_E2 | INALTERADO: **o valor sob a chave montada fica na saída** |
| `perform set_config(concat('app.', v_k), 'segredo123', false);` (RC09) | SEGUIR_E2 | INALTERADO: **idem** |
| `h := jsonb_build_object('Authorization', concat_ws(' ', 'Bearer', v_tok));` (RC03) | SEGUIR_E2 | MASCARADO, mas só o separador: `concat_ws('[omitido]', 'Bearer', v_tok)` |

Conclusão: a lacuna é real nas duas camadas. A E1 não vê a forma, e o G6 não aciona. A R9 deixa na saída o valor
literal quando o nome do par é montado por função (RC08, RC09). Esse é exatamente o risco que o G6 existe para cobrir
("nome sensível montado dinamicamente e não resolúvel").

### 6.2 Opções

| Opção | Descrição | Avaliação |
|---|---|---|
| A. **G6c na E3** (recomendada) | A E3 aplica o **mesmo predicado do G6** (mesma lista `sb_frag`/`sb_frag_comp` e mesma normalização, por referência ao código aprovado da E1, sem cópia divergente) a três formas que a E1 não vê. A regra de cessão da §5 vale igual | Paridade com `\|\|`; E1 intacta; custo medido no material real = 0 (§6.4) |
| B. Só R1–R8 + regra U | Sem predicado de fragmento | Deixa passar `v := concat('tailsecret9', v_x)` (literal NENHUM sem gatilho → (f)). Mais fraco que a paridade com `\|\|` |
| C. Corrigir a E1 | — | Vetado: a E1 aprovada não muda |

As três formas do G6c (opção A) são:

1. Segmento `concat`/`concat_ws` anotado pela E2 [G].
2. Chamada `format(…)` com argumento não constante.
3. Literal operando de `EXECUTE` (SQL dinâmico opaco).

### 6.3 Especificação do G6c (D-E3-8)

| Forma | Quando aciona | Cessão |
|---|---|---|
| `concat`/`concat_ws` com argumento não constante, **qualquer schema** (`pg_catalog.`, `public.`…; o nome é o último componente; função de usuário homônima é tratada igual, pelo lado seguro), inclusive com cast no caminho | algum literal da chamada casa com o predicado do G6 | §5, com o segmento e a associação da E2 [G] |
| `format(…)` com argumento não constante | idem | A E2 não anota `format` como segmento. Sem associação EXATA, **nunca cede** (RC14, RC15). Ampliar exigiria revisar a E2 aprovada |
| Literal operando de `EXECUTE` (SQL dinâmico dentro de literal) | o conteúdo do literal casa com o predicado | Nunca cede: o literal é OPACO (`G6c:sql_dinamico_opaco`, RC21). Sem fragmento, segue as regras normais com status OPACO no rastreio (RC22) |

Os demais pontos:

- **`VARIADIC`, `COLLATE`** e as outras formas `NAO_DOBRAVEL` da E2 não ganham dobra. Se o alvo é sensível, R2
  cobre pelo operando inteiro (RC23).
- **Chave montada** (RC08, RC09): a regra de chave dinâmica do R1 (§4, D-E3-6) fecha mesmo sem fragmento.

### 6.4 Custo no material real (`projecao-real-e3.tsv`)

Contagem **lexical** nas 1.186 entradas reais, feita com o lexer da E1 aprovada por `projeta-real-e3.py`. Ela não executa nenhuma regra da E3 (o código não existe): só localiza as formas que as regras novas tocariam. Examinados:

- 352 `jsonb_build_object`;
- 22 `set_config`;
- 2 `concat_ws`;
- 0 `format`, 0 `concat`, 0 `EXECUTE`.

| Regra nova | Ocorrências no material real |
|---|---|
| G6c com fragmento (aciona) | **0** |
| `concat_ws` com variável sem fragmento (não aciona) | 2: a mesma chave de permissão, no corpus e na função `funcao:168` |
| Chave dinâmica com valor literal (G9) | **0** |
| `EXECUTE` com literal | **0** |

**Isso não é risco global zero.** O material são as 1.949 entradas já publicadas. Objetos de produção que a coleta
ainda não trouxe não foram vistos.

## 7. G8 e o contrato da candidata em falha fechada (requisito 5)

O G8 da E1 (detector residual, padrões da r9 byte a byte) **não muda**. A E3 acrescenta, antes das regras, o
contrato da candidata pedido na revisão de auditoria 1 da E1 (§7). Ele vale para as duas candidatas: a saída da R9
(a efetiva) e a projeção da própria E3.

| Situação da candidata | Definição | Decisão | Casos | A E1 hoje |
|---|---|---|---|---|
| AUSENTE | `NULL` com texto não nulo | OMITIDO `G8:candidata_ausente` | K01, K21 | G8 não avaliado (G8d) → falha **aberta** |
| VAZIA | diferente da entrada e só com caracteres da lista de 34 do contrato C2 da v5 (29 `isspace` + 200B–200D, 2060, FEFF) | OMITIDO `G8:candidata_vazia` | K02–K10 | não acusa → falha **aberta** |
| INVALIDA | não é omissão inteira e o alinhamento [A] da E2 dá INDETERMINADO: esqueleto diferente, saída de outra entrada, texto que já contém `[omitido` | OMITIDO `G8:candidata_invalida` | K11–K13 | K11 e K13 não acusados |
| OMITIDA_INTEIRA | começa por `[omitido: ` | válida, sem alinhamento; o campo fica omitido | K22 | idem |
| MODO_INVALIDO | `modo_residual` nulo ou fora de {sql, texto} | OMITIDO | K14, K15 | já fecha (CM3, CM4) |
| VESTIGIO | o detector residual acha padrão | OMITIDO | K16, K23 | já fecha |
| ERRO_RESIDUAL | a avaliação do detector devolve `NULL` ou erro | OMITIDO `G8:erro_residual` | K20 (injeção) | não especificado |
| Projeção AUSENTE/VAZIA | a montagem da E3 falhou | OMITIDO `G8:projecao_*` | K24, K25 (injeção) | — |

**Identidade não é candidata vazia.** Entrada só com espaços e saída idêntica, ou entrada e saída vazias, são
INALTERADO, como no contrato da v5 (K18, K19). A conferência `CONTRATO_V5` usa a função `contrato` do avaliador
congelado da v5 em todos os casos G8 com conferência.

**G8d.** A expectativa congelada da E1 ("não avaliado") continua válida para a sombra da E1. Para a decisão
combinada da E3 há um **supersede proposto** em `supersede-e3-proposto.tsv`: `OMITIDO`, `G8:candidata_ausente`
(K21). Ele só vale se o desenho da E3 for aprovado.

**Duas premissas corrigidas após a medição** (visíveis no diff entre `8f21589` e o commit de conteúdo):

- **K12:** a E1 também acusa vestígio, porque `def4` ficou na candidata.
- **K23:** candidata idêntica à entrada é válida pelo contrato, mas o detector residual acha o par `apikey`. A
  expectativa passou de MASCARADO para OMITIDO `G8:vestigio_residual`.

Nenhuma outra expectativa mudou.

## 8. Matriz de testes (requisito 7)

**98 casos propostos** em `matriz-e3-proposta.tsv`, gerados por `gen_matriz_e3.py`. Componentes:

| Componente | Conteúdo |
|---|---|
| G6 | Cessão ou manutenção do G6 (os 5 conflitos e 17 adversariais/positivos) |
| FN | Os 4 falsos negativos da E1 |
| G8 | Contrato da candidata |
| RC1 | Achado R-C1 |
| E2 | Consumo das anotações |
| ARV | Árvore e escopo |

Cada caso traz:

- classe esperada do campo;
- motivo;
- cessão do G6;
- decisão esperada por literal;
- premissa sobre a E1;
- caso da E2 consumido;
- compatibilidade com o oráculo.

Os totais abaixo **não são escritos à mão**. O verificador gera os arquivos e a reprodução confere que as cópias
embutidas são idênticas.

<!-- inicio: tabela-conferencias-e3.md (gerada pelo verificador; não editar) -->
| Componente | Casos especificados | Positivos | Negativos | Adversariais | Casos com conferência executável | Conferências OK | Conflitos declarados sem supersede | Conflitos com supersede proposto (não aprovado) | Falhas | Casos sem conferência executável |
|---|---|---|---|---|---|---|---|---|---|---|
| G6 | 22 | 9 | 0 | 13 | 22 | 36 | 0 | 1 | 0 | 0 |
| FN | 4 | 4 | 0 | 0 | 4 | 16 | 0 | 0 | 0 | 0 |
| G8 | 25 | 0 | 4 | 21 | 22 | 45 | 0 | 0 | 0 | 3 |
| RC1 | 24 | 6 | 3 | 15 | 24 | 27 | 0 | 0 | 0 | 0 |
| E2 | 11 | 1 | 3 | 7 | 8 | 10 | 0 | 0 | 0 | 3 |
| ARV | 12 | 5 | 4 | 3 | 12 | 12 | 0 | 0 | 0 | 0 |
| **Total** | **98** | 25 | 14 | 59 | 92 | 146 | 0 | 1 | 0 | 6 |

Conferências globais: 59 OK, 0 falha. **Testes de comportamento da E3 executados: 0** (o código da E3 não existe).
<!-- fim: tabela-conferencias-e3.md -->

**O que as conferências provam e o que não provam.**

| Conferência | Prova | Não prova |
|---|---|---|
| `E1_PREMISSA` | A premissa do caso sobre a E1 aprovada é verdadeira em todas as leituras léxicas que se aplicam à natureza dela e nas duas sessões, com decisão da E1 coerente com o diagnóstico (`premissa_ok`, coberta por 44 autotestes) | O que a E3 vai decidir |
| `E2_ANOT` | O caso da E2 citado existe e diz o que o caso da E3 consome | Que a E2 implementada produzirá isso |
| `ORACULO` | A classe projetada é aceita pelo oráculo v4. O caso R30 aparece como `CONFLITO_SUPERSEDE_PROPOSTO` (coberto pela sobreposição proposta da §5.1; não conta como OK) | Que a saída da E3 atenderá `deve_sumir`/`deve_permanecer` |
| `R9_LOCAL_PUBLICADO` | O harness local reproduz a saída publicada da R9 | Nada sobre a E3 |
| `CONTRATO_V5` | O motivo G8 do caso é o que o contrato congelado da v5 dá à candidata | Que a E3 o implementará |
| `CANDIDATA_DE_OUTRO` | A candidata vem de outro registro | — |

Os 6 casos sem conferência executável usam injeção de falha (AN01–AN03, K20, K24, K25). Eles só podem ser testados
com o código.

**Diferenças projetadas R9 × E3** (o relatório "sai/fica" exigido pelo v3, na escala da matriz):

<!-- inicio: tabela-diferencas-r9-e3.md (gerada pelo verificador; não editar) -->
| Componente | IGUAL | INALTERADO → MASCARADO | INALTERADO → OMITIDO | MASCARADO → OMITIDO |
|---|---|---|---|---|
| G6 | 9 | 0 | 4 | 9 |
| FN | 4 | 0 | 0 | 0 |
| G8 | 3 | 0 | 3 | 19 |
| RC1 | 8 | 2 | 13 | 1 |
| E2 | 3 | 3 | 1 | 4 |
| ARV | 6 | 3 | 2 | 1 |
| **Total** | 33 | 8 | 23 | 34 |

Coluna "A → B": a R9 (rodada hoje sobre a entrada, sem candidata) dá A; a E3 proposta projeta B. Projeção do desenho, não execução da E3.
<!-- fim: tabela-diferencas-r9-e3.md -->

Na classe do campo, nenhuma diferença projetada vai no sentido "a R9 mascara e a E3 deixa inalterado". Há uma
diferença no sentido contrário **por literal**: em Y21 e AR09, a R9 mascara a chave interna `'n'` do construtor
aninhado, e a E3 a preserva por (b), porque é chave NENHUM em posição conhecida. O segredo continua mascarado nos
dois. É exatamente o tipo de diferença que o CE3-8 manda explicar uma a uma. As diferenças de classe formam três
grupos:

- **INALTERADO → MASCARADO.** A R9 não mascara e a E3 mascara: homóglifo AN05, ordem invertida AR10, parênteses
  AR03/AR11 e a regra U em AN08/AN10.
- **INALTERADO → OMITIDO.** G6 mantido onde a R9 nada mascara, chave dinâmica, R-C1, contrato da candidata
  (K13, K21, K22) e G5 (AN04).
- **MASCARADO → OMITIDO.** Casos em que a E3 não consegue provar a associação: G6 mantido, contrato da candidata e
  injeções.

O custo dessas omissões no material real está na §6.4 e terá de ser medido de novo na E3 (CE3-7).

**Regressão obrigatória na implementação** (`conjuntos-regressao-e3.tsv`, SHA-256 e contagens conferidos):

| Conjunto | Contagem | Uso |
|---|---|---|
| Oráculo v4 | 935 casos vigentes (1.052 linhas `id#grupo`) | Contrato C2 da v5 |
| Matriz consolidada do v3 | 188 casos | |
| Nomes do v3 | 111 | |
| Saída publicada da R9 | 747 registros | |
| Casos da E1 | 83 + 18 + 5 | |
| Regressão da E1 | 1.949 entradas | |
| Matriz da E2 | 298 casos | |

## 9. Dependências de versão do PostgreSQL (requisito 9)

Nada foi consultado em produção. Levantamento estático das funções usadas pelo que já existe e do que a E2/E3
pressupõem:

| Recurso | Versão mínima | Onde está | Consequência |
|---|---|---|---|
| `regexp_like`, `regexp_count` | **15** ([matriz de recursos do PostgreSQL](https://www.postgresql.org/about/featurematrix/detail/regexp_count-regexp_instr-regexp_like)) | **Já na R9** (blocos 1 e 4) e na sombra da E1 (`regexp_like`, G8) | É o piso real da cadeia, acima do `normalize`. Em versão menor, o bloco falha com erro de função inexistente (sem vazamento, mas sem coleta) |
| `normalize(…, NFD)` | 13 | E2 [N] (D-E2-3) | Coberto pelo piso 15 |
| `WITH … AS MATERIALIZED` | 12 | Sombra da E1 | Coberto |
| `current_setting('server_encoding')`, `bit(64)::bigint`, `chr`, `convert_from` | antigas | E2 [D] | Codificação decidida em tempo de execução (D-E2-9) |
| E3 | — | — | **A E3 não pode usar recurso acima do piso 15.** Critério CE3-14 por leitura estática |

**Pendência mantida:** confirmar versão (≥ 15) e codificação de produção antes do código da E2 (exigência do CE14
da E2) e, de novo, antes de qualquer execução dos blocos em produção. A consulta só leitura
`select version(); show server_encoding;` cabe ao titular. Não foi pedida nem executada nesta etapa.

## 10. Critérios objetivos de aprovação da E3 (requisito 8)

| # | Critério | Medida | Meta |
|---|---|---|---|
| CE3-1 | Modo sombra | `sb_resultado`/`sb_diag` da E1 (106 casos + 1.949 + fuzz), `sb2_anot` da E2 e saída R9 dos 4 blocos × on/off (data do bloco 3 normalizada) | Byte a byte iguais às versões aprovadas |
| CE3-2 | Matriz da E3 | 98 casos: classe, motivo, G6 e decisão por literal | 100 %, exceto os conflitos declarados (hoje só Y05), que só fecham com o supersede da família aprovado pelo auditor (D-E3-4, §5.1) |
| CE3-3 | Rastreio C18 | Todo literal de 935 + 1.949 + 98 | Uma linha por literal e leitura; nenhum PRESERVAR sem (a)–(f); nenhum por DESCONHECIDO ou forma lexical; nenhum gatilho preservado em DESCONHECIDO |
| CE3-4 | Cessão do G6 | Y01–Y22 + RC (G6c) | Cede só com C-G6-1…7; mutantes da §10.1 mortos |
| CE3-5 | Contrato da candidata | 25 casos G8 + `CONTRATO_V5` | Nenhuma candidata ausente, vazia, inválida ou com erro passa; identidade nunca é "vazia" |
| CE3-6 | R-C1 | 24 casos RC + projeção real | 100 %; contagem real re-medida igual à §6.4 ou diferenças explicadas; E1 inalterada |
| CE3-7 | Projeção 6.3 | 217 funções, 529 expressões, 440 corpus | Só na implementação, executada em sombra (a contagem lexical da §6.4 não substitui esta medida): 0 omissões e 0 máscaras novas nas expressões, os 3 FP reais da r9 resolvidos; toda omissão ou máscara nova explicada uma a uma |
| CE3-8 | Diferenças contra a R9 | Relatório "sai/fica" por literal em 935 + 1.949 | Toda diferença com regra e evidência; **nenhum literal que a R9 mascara e a E3 preserva** sem evidência (a)–(e) |
| CE3-9 | Oráculo em sombra | Projeção da E3 avaliada pelo C2 da v5 | C1 = 0 vazamento; C2 = 935 com a sobreposição da família aplicada só se aprovada (senão, 935 menos os 3 da família); nenhum outro conflito; reprovações listadas |
| CE3-10 | ON = OFF | Decisões e projeções | Idênticas onde a E1 não acionou G1 |
| CE3-11 | Sem erro | ≥ 10.000 entradas fuzz (as da E2 + estruturas aninhadas) × UTF8, LATIN1, SQL_ASCII | 0 erro do PostgreSQL |
| CE3-12 | Mutação | §10.1 | 100 % dos não equivalentes |
| CE3-13 | Desempenho | E1 + E2 + E3 por bloco (tpol) | ≤ 2× R9 e < 30 s; volume de produção continua não medido |
| CE3-14 | SQL puro e versão | Leitura estática | Invariantes da §2; nenhum recurso acima do PostgreSQL 15 |
| CE3-15 | Processo | git | Matriz e mutantes congelados antes do código; complementares e supersede em arquivos próprios |
| CE3-16 | Reprodução | `verifica-desenho-e3.sh`, estendido no commit de congelamento com os testes de comportamento | 100 %; consistência separada de comportamento; totais gerados |

### 10.1 Mutantes obrigatórios (escritos antes da 1ª execução completa)

Cessão do G6:

1. Cede sem associação EXATA.
2. Cede com nome FRACO.
3. Cede por alias.
4. Aceita (f) em literal aninhado.
5. Aceita (b) em literal aninhado.
6. Cede sem conferir a projeção.
7. Cede com outro portão.
8. Cede por segmento e não por campo.
9. Aceita máscara da camada [9] como prova.

Contrato da candidata:

10. Ignora candidata nula.
11. Ignora candidata vazia.
12. Lista de espaços sem U+200B ou sem FEFF.
13. Identidade de espaços tratada como vazia.
14. Aceita saída de outro registro.
15. Aceita texto com `[omitido`.
16. Erro residual tratado como aprovação.

Regras e consumo da E2:

17. Herança atravessa subconsulta.
18. Chave dinâmica preserva o valor.
19. Dobra contada como vários literais.
20. G6c ignora `format`.
21. G6c só reconhece `pg_catalog.`.
22. G6c ignora `EXECUTE`.
23. Anotação ausente segue.
24. Anotação duplicada escolhe a primeira.
25. INDETERMINADO tratado como EXATA.
26. DESCONHECIDO preserva.
27. Separador de `concat_ws` preservado em posição sensível.
28. Grupo AND para no parêntese.

Mais um mutante por regra R1–R9, por evidência (a)–(f) e por passo da §2.1.

### 10.2 Evidências, reprodução e rastreabilidade

- **Congelamento:**
  - antes do código, o commit "congela E3" traz a matriz com os ajustes do auditor, os mutantes da §10.1, a linha
    de base da E1 e da R9 nesses casos e o verificador;
  - a reprodução confere, por `git diff <congelamento> HEAD`, que nada disso mudou;
  - expectativa corrigida só por `supersede-e3-proposto.tsv` (ou pelo arquivo que o auditor indicar ao aprová-lo), com justificativa e aprovação.
- **Relatório:** separa conferência de consistência de teste de comportamento e lista os conflitos declarados à
  parte.
- **Protocolo de evidência em duas fases** (o mesmo da E2): commit de conteúdo → execução `MODO=gerar` → commit de
  evidência 1 (só log e `SHA256SUMS`) → execução estrita no checkout dele, acrescentada ao log → commit de
  evidência 2.

## 11. Riscos, casos não suportados e situações que fecham (requisito 10)

**Situações que resultam em bloqueio (`OMITIDO`):**

- portão da E1;
- violação do contrato da E2;
- candidata ausente, vazia, inválida ou com erro residual;
- G9, inclusive por chave dinâmica e por estrutura não modelada;
- G6 ou G6c sem prova;
- projeção ausente, vazia ou incoerente;
- literal sem rastreio.

**Situações que resultam em `SEM_CONFERENCIA`:**

- **No rastreio:** literal OPACO sem fragmento, que segue as regras normais e fica marcado; e comentário, que não é
  analisado e fica para a camada [9].
- **Na auditoria:** casos de injeção (6) e formas que o scanner auxiliar não suporta.

| # | Risco | Tipo | Evidência | Tratamento |
|---|---|---|---|---|
| R-E3-1 | Cessão estrita demais: R2 mascara, mas a E2 não dá EXATA (Y07), ou `format` sem anotação (RC15) → omissão | Perda | Sintéticos; G6 em material real = 0 (E1) | Lado seguro; reavaliar só com caso real |
| R-E3-2 | R30, Q12 e T12 continuam omitidos; o oráculo aceita só MASCARADO | Conflito C2 | Y05, `casos-familia-r30-e3.tsv` | Supersede proposto da família (D-E3-4, §5.1); se não for aprovado, o C2 reprova os 3 na E4 |
| R-E3-3 | A lista `sb_frag` herdada junta palavras (`notpriced` → `otp`) e casa fragmentos curtos | FP do G6c | Revisão E1 §6 | Custo real medido = 0; recomendação da E1 (fronteira de palavra) fica fora: mudaria o G6 |
| R-E3-4 | Chave dinâmica omite campos legítimos (`jsonb_build_object(v_k, 'x')`) | Perda | 0 de 352 construtores reais | Medir de novo com objetos de produção |
| R-E3-5 | A E3 depende da E2 implementada | Cronograma | — | DEP-1 |
| R-E3-6 | A projeção da E3 não passa pela camada [9]; o G8 sobre a candidata final só existe na E4 | Cobertura | §2.1 | Na E3, o G8 vale para a candidata R9 e o contrato para a projeção |
| R-E3-7 | Árvore em SQL puro (CTE recursiva) pode estourar o orçamento de desempenho | Desempenho | — | CE3-13 por bloco; limites do G7 já cortam profundidade > 64 |
| R-E3-8 | Separador e formato mascarados (RC03) reduzem a legibilidade | Usabilidade | — | Aceito: R8 sem exceção |
| R-E3-9 | Objetos de produção ainda não coletados | Cobertura | §6.4 | CE9 da E2 e CE3-7 re-rodados a cada coleta |
| R-E3-10 | SQL dinâmico opaco sem fragmento passa com status OPACO | FN | RC22 | Camada [9] e detector residual continuam |
| R-E3-11 | Versão de produção < 15 quebraria a R9 atual | Disponibilidade | §9 | Confirmar a versão antes da E5 |

**Dependências:**

| # | Dependência |
|---|---|
| DEP-1 | Implementação da E2 autorizada, entregue e aprovada (`sb2_anot`) |
| DEP-2 | Versão ≥ 15 e codificação de produção confirmadas |
| DEP-3 | Aprovação do supersede proposto da família R30/Q12/T12 (D-E3-4) antes da E4 |
| DEP-4 | Aceite do supersede do G8d |
| DEP-5 | Aceite pelo auditor dos ajustes desta matriz antes do congelamento |

## 12. Decisões D-E3-1 a D-E3-11

| # | Decisão proposta | Justificativa | Efeito em G5/G6/G8 |
|---|---|---|---|
| D-E3-1 | A E3 é sombra: decide e projeta, mas a R9 continua sendo a saída efetiva até a E4 | Plano do v3; reversibilidade | nenhum |
| D-E3-2 | Anotação da E2 é fato, não autorização; lacuna, incoerência ou duplicidade → OMITIR; INDETERMINADO nunca é valor | Requisito 3 | nenhum |
| D-E3-3 | Cessão do G6 exige associação EXATA sensível (E2) **e** máscara R1–R8 no rastreio (E3) **e** confirmação na projeção. Literal aninhado só (a)/(c) com classe de nome | Requisito 4; duas derivações independentes | G6 **inalterado na E1**; cessão só em sombra |
| D-E3-4 | Família R30 (R30#r8-complemento, Q12#r8, T12#r7): supersede **proposto** para `MASCARADO\|OMITIDO`, alternativa A escolhida pelo titular em 09/12/2026, sujeita à auditoria independente. Lista fechada de 3 chaves com impressão SHA-256 e critério S1–S7 (§5.1); a E3 continua projetando OMITIDO; `deve_sumir` obrigatório, `deve_permanecer` só se MASCARADO; caso fora da lista continua conflito. Descartadas: (b) regra nova para `PASSWORD` em SQL dinâmico (superfície grande, risco de vazamento, desenho próprio); (c) manter o conflito (exceção permanente ao C2) | Omitir é o lado seguro; SQL dinâmico não é analisado por R1–R8; oráculo não é reescrito | nenhum |
| D-E3-5 | Herança de R1/R2/R8 para em subconsulta; construtor aninhado herda nos valores e preserva chaves FRACO/NENHUM por (b) | Oráculo do F05 exige `'service_key'`; G34 da E2 | nenhum |
| D-E3-6 | Construtor R1 com chave/nome não literal e valor literal não vazio → G9 `chave_dinamica` | Princípio do v3 (vínculo indeterminável → omissão); fecha RC08/RC09 | nenhum |
| D-E3-7 | Valor dobrado é um literal para a regra U; máscara em cada componente | D-E2-10 | nenhum |
| D-E3-8 | G6c: predicado do G6 (mesma lista, por referência) aplicado pela E3 a `concat`/`concat_ws` (qualquer schema), `format` e literal de `EXECUTE`; mesma cessão; `format` e `EXECUTE` nunca cedem | Requisito 6, sem alterar a E1 | G6 inalterado; novo portão só na E3 |
| D-E3-9 | Conjunto entre parênteses com OR pertence ao grupo AND | Lado conservador | nenhum |
| D-E3-10 | Contrato da candidata (§7) para a saída R9 e para a projeção; supersede proposto do G8d | Requisito 5; E1 §7 | G8 **inalterado**; contrato acrescentado antes dele na E3 |
| D-E3-11 | R8 mascara todos os literais da cadeia em posição sensível, inclusive separador e formato | v3 R8 sem exceção | nenhum |

## 13. Parecer

**O desenho da E3 está pronto para auditoria independente. Não está aprovado nem autorizado para
implementação.**

Ele:

- define a fronteira E1/E2/E3;
- especifica o consumo da E2 sem dar a ela poder de decisão;
- fixa a regra de cessão do G6 por prova dupla mais confirmação na projeção;
- fecha o G8 para candidata ausente, vazia, inválida ou com erro;
- trata o R-C1 sem tocar a E1.

Ficam abertos:

- a aprovação do supersede proposto da família R30/Q12/T12 (D-E3-4);
- a dependência da implementação da E2;
- a versão do PostgreSQL de produção.

## Anexo · Arquivos e reprodução

| Arquivo | Papel |
|---|---|
| `REGISTRO-APROVACAO-E2.md` | Registro da aprovação do desenho da E2 e pendências herdadas |
| `DESENHO-E3.md` | Este documento |
| `gen_matriz_e3.py` → `matriz-e3-proposta.tsv` | Matriz proposta (98 casos) |
| `mede-linha-de-base-e3.py` → `linha-de-base-e3.tsv` | E1 aprovada e motor exato da R9 nos casos (on/off) |
| `verifica-matriz-e3.py` → `resultado-verificacao-e3.tsv`, `tabela-conferencias-e3.md`, `tabela-diferencas-r9-e3.md` | Conferências de consistência e tabelas geradas |
| `projeta-real-e3.py` → `projecao-real-e3.tsv` | Custo das regras novas no material real |
| `conjuntos-regressao-e3.tsv` | Conjuntos de regressão com SHA-256 e contagem |
| `supersede-e3-proposto.tsv` | G8d e família R30/Q12/T12 (propostos, não aprovados) |
| `familia_r30_e3.py` | Sobreposição proposta da família R30 (condições S1–S7), aplicada em memória (revisão corretiva 3) |
| `casos-familia-r30-e3.tsv` | Casos complementares da família: Q12, T12, semelhantes e adversariais (congelados em `86ca079`) |
| `verifica-familia-r30-e3.py` → `resultado-familia-r30-e3.tsv`, `tabela-familia-r30-e3.md` | Funil, varredura, autotestes e mutantes da sobreposição |
| `verifica-desenho-e3.sh`, `reproducao-desenho-e3.log`, `SHA256SUMS` | Reprodução em duas fases e hashes |
| `confere-referencias-e3.py` | Confere que todo arquivo citado nos documentos existe no caminho citado (revisão corretiva 1) |

**Reprodução:**

```
git worktree add /tmp/audv5 2e59ed3        # pasta auditoria/ congelada (AUD)
git checkout auditoria/h3b-r10-e3-desenho
PSQL="runuser -u postgres -- psql" bash auditoria/h3b-r10-e3-desenho/verifica-desenho-e3.sh /tmp/audv5/auditoria
```

O PostgreSQL local precisa ter o banco `t3`, onde rodam a sombra da E1 e o motor da R9 (é o banco padrão de
`../h3b-r10-e1/sombra_comum.py`).

**Protocolo:**

1. **Fase 1:** `MODO=gerar` no commit de conteúdo. A rastreabilidade fica N/A e fora do total.
2. **Fase 2:** modo estrito no commit de evidência da fase 1, com a saída acrescentada ao log.
3. Os commits de evidência só alteram `reproducao-desenho-e3.log` e `SHA256SUMS`.
